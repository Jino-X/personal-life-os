-- =============================================================================
-- Personal Life OS — Phase 4: reminders + notifications
-- bill_reminders (auto from bills, custom per bill, standalone/recurring),
-- notifications (history + delivery dedupe), scheduling trigger, mark_bill_paid
-- with recurrence, and service-role helpers used by the dispatch Edge Function.
-- =============================================================================

-- Links a recurring bill to the bill it was generated from (prevents doubles).
alter table public.bills add column series_parent_id uuid;
alter table public.bills
  add constraint bills_series_parent_fk foreign key (user_id, series_parent_id)
  references public.bills (user_id, id) on delete set null (series_parent_id);
create unique index bills_series_parent_key on public.bills (series_parent_id) where series_parent_id is not null;

-- -----------------------------------------------------------------------------
-- bill_reminders
-- -----------------------------------------------------------------------------

create table public.bill_reminders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  bill_id uuid,
  kind text not null default 'standalone' check (kind in ('auto', 'custom', 'standalone')),
  title text not null check (char_length(btrim(title)) between 1 and 160),
  notes text check (char_length(notes) <= 1000),
  remind_at timestamptz not null,
  offset_days integer check (offset_days between 0 and 60),
  recurrence text not null default 'none' check (recurrence in ('none', 'daily', 'weekly', 'monthly', 'yearly')),
  status text not null default 'pending'
    check (status in ('pending', 'processing', 'sent', 'failed', 'cancelled', 'skipped', 'done')),
  attempts integer not null default 0,
  sent_at timestamptz,
  completed_at timestamptz,
  last_error text check (char_length(last_error) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (user_id, bill_id) references public.bills (user_id, id) on delete cascade,
  constraint bill_reminders_kind_bill check ((kind = 'standalone') = (bill_id is null)),
  constraint bill_reminders_auto_offset check (kind <> 'auto' or offset_days is not null)
);

create unique index bill_reminders_auto_key on public.bill_reminders (bill_id, remind_at) where kind = 'auto';
create index bill_reminders_due_idx on public.bill_reminders (remind_at) where status in ('pending', 'processing');
create index bill_reminders_user_idx on public.bill_reminders (user_id, status, remind_at);

create trigger bill_reminders_set_updated_at
  before update on public.bill_reminders
  for each row execute function public.set_updated_at();

alter table public.bill_reminders enable row level security;
create policy "bill_reminders_select_own" on public.bill_reminders for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "bill_reminders_insert_own" on public.bill_reminders for insert to authenticated
  with check ((select auth.uid()) = user_id and kind <> 'auto');
create policy "bill_reminders_update_own" on public.bill_reminders for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "bill_reminders_delete_own" on public.bill_reminders for delete to authenticated
  using ((select auth.uid()) = user_id);

-- -----------------------------------------------------------------------------
-- notifications: delivery history. (user_id, dedupe_key) is unique so the same
-- reminder can never be delivered twice, even if dispatch runs concurrently.
-- -----------------------------------------------------------------------------

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  reminder_id uuid references public.bill_reminders (id) on delete set null,
  bill_id uuid references public.bills (id) on delete set null,
  kind text not null check (kind in ('bill_reminder', 'reminder', 'bible', 'system', 'test')),
  title text not null check (char_length(title) <= 200),
  body text check (char_length(body) <= 1000),
  url text check (char_length(url) <= 500),
  dedupe_key text not null check (char_length(dedupe_key) <= 200),
  channel text not null default 'push' check (channel in ('push', 'in_app')),
  status text not null default 'pending' check (status in ('pending', 'sent', 'failed', 'in_app')),
  provider_id text check (char_length(provider_id) <= 200),
  error text check (char_length(error) <= 500),
  scheduled_for timestamptz,
  sent_at timestamptz,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, dedupe_key)
);

create index notifications_user_created_idx on public.notifications (user_id, created_at desc);
create index notifications_user_unread_idx on public.notifications (user_id) where read_at is null;

alter table public.notifications enable row level security;
create policy "notifications_select_own" on public.notifications for select to authenticated
  using ((select auth.uid()) = user_id);
-- Users may only mark notifications read/unread or delete them; inserts come from Edge Functions.
create policy "notifications_update_own" on public.notifications for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "notifications_delete_own" on public.notifications for delete to authenticated
  using ((select auth.uid()) = user_id);

revoke update on public.notifications from authenticated;
grant update (read_at) on public.notifications to authenticated;

-- -----------------------------------------------------------------------------
-- Scheduling: materialise reminders from bill due date + offsets + time,
-- in the user's time zone.
-- -----------------------------------------------------------------------------

create or replace function public.schedule_bill_reminders(p_bill_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  b public.bills;
  v_tz text;
  v_time time;
  v_off integer;
  v_at timestamptz;
begin
  select * into b from public.bills where id = p_bill_id;
  if not found then
    return;
  end if;

  -- Drop the previous auto schedule (sent rows are kept as history).
  update public.bill_reminders
  set status = 'cancelled'
  where bill_id = b.id and kind = 'auto' and status = 'pending';

  if b.status <> 'unpaid' then
    update public.bill_reminders set status = 'cancelled'
    where bill_id = b.id and status = 'pending';
    return;
  end if;

  if not b.reminders_enabled or b.due_date is null then
    return;
  end if;

  select p.timezone into v_tz from public.profiles p where p.id = b.user_id;
  select s.bill_reminder_time into v_time from public.app_settings s where s.user_id = b.user_id;
  v_tz := coalesce(v_tz, 'Asia/Kolkata');
  v_time := coalesce(b.reminder_time, v_time, '09:00'::time);

  foreach v_off in array b.reminder_offsets loop
    v_at := ((b.due_date - v_off)::timestamp + v_time) at time zone v_tz;
    if v_at > now() - interval '6 hours' then
      insert into public.bill_reminders (user_id, bill_id, kind, title, remind_at, offset_days)
      values (b.user_id, b.id, 'auto', b.title, v_at, v_off)
      on conflict (bill_id, remind_at) where kind = 'auto'
      do update set
        status = case when public.bill_reminders.status = 'cancelled' then 'pending' else public.bill_reminders.status end,
        title = excluded.title,
        offset_days = excluded.offset_days;
    end if;
  end loop;
end;
$$;

revoke all on function public.schedule_bill_reminders(uuid) from public, anon, authenticated;

create or replace function public.bills_schedule_reminders()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.schedule_bill_reminders(new.id);
  return null;
end;
$$;

create trigger bills_schedule_reminders
  after insert or update of due_date, reminder_offsets, reminder_time, reminders_enabled, status, title
  on public.bills
  for each row execute function public.bills_schedule_reminders();

-- Changing the default reminder time or time zone reschedules unpaid bills.
create or replace function public.reschedule_user_reminders()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := case when tg_table_name = 'profiles' then new.id else new.user_id end;
  v_bill uuid;
begin
  for v_bill in select id from public.bills where user_id = v_user and status = 'unpaid' and due_date is not null loop
    perform public.schedule_bill_reminders(v_bill);
  end loop;
  return null;
end;
$$;

create trigger profiles_reschedule_reminders
  after update of timezone on public.profiles
  for each row when (old.timezone is distinct from new.timezone)
  execute function public.reschedule_user_reminders();

create trigger app_settings_reschedule_reminders
  after update of bill_reminder_time on public.app_settings
  for each row when (old.bill_reminder_time is distinct from new.bill_reminder_time)
  execute function public.reschedule_user_reminders();

-- Schedule reminders for bills that already exist.
select public.schedule_bill_reminders(id) from public.bills where status = 'unpaid';

-- -----------------------------------------------------------------------------
-- mark_bill_paid: pay a bill, optionally record the expense, and create the
-- next bill of a recurring series. Runs as the caller (RLS applies).
-- -----------------------------------------------------------------------------

create or replace function public.mark_bill_paid(
  p_bill_id uuid,
  p_paid_on date default current_date,
  p_amount numeric default null,
  p_record_expense boolean default true,
  p_payment_method_id uuid default null
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  b public.bills;
  v_amount numeric(14, 2);
  v_tx uuid;
  v_next uuid;
  v_step interval;
begin
  select * into b from public.bills where id = p_bill_id and user_id = auth.uid() for update;
  if not found then
    raise exception 'Bill not found' using errcode = 'P0002';
  end if;
  if b.status = 'paid' then
    return null;
  end if;
  if p_amount is not null and (p_amount < 0 or p_amount >= 1000000000000) then
    raise exception 'Invalid amount' using errcode = '22003';
  end if;

  v_amount := coalesce(p_amount, b.amount);
  v_tx := b.transaction_id;

  if p_record_expense and v_tx is null and coalesce(v_amount, 0) > 0 then
    insert into public.transactions (
      user_id, amount, currency, category_id, payment_method_id, merchant, description, spent_on, origin, bill_id
    ) values (
      b.user_id, v_amount, b.currency, b.category_id, p_payment_method_id,
      coalesce(b.merchant, b.title), coalesce(b.description, b.title), p_paid_on, 'bill', b.id
    )
    returning id into v_tx;
  end if;

  update public.bills
  set status = 'paid', paid_on = p_paid_on, amount = v_amount, transaction_id = v_tx
  where id = b.id;

  if b.recurrence <> 'none' and b.due_date is not null
     and not exists (select 1 from public.bills where series_parent_id = b.id) then
    v_step := case b.recurrence
      when 'weekly' then interval '7 days'
      when 'monthly' then interval '1 month'
      when 'quarterly' then interval '3 months'
      else interval '1 year' end;
    insert into public.bills (
      user_id, title, merchant, bill_type, amount, currency, due_date, category_id, description,
      recurrence, reminders_enabled, reminder_offsets, reminder_time, series_parent_id
    ) values (
      b.user_id, b.title, b.merchant, b.bill_type, b.amount, b.currency, (b.due_date + v_step)::date,
      b.category_id, b.description, b.recurrence, b.reminders_enabled, b.reminder_offsets, b.reminder_time, b.id
    )
    returning id into v_next;
  end if;

  return v_next;
end;
$$;

grant execute on function public.mark_bill_paid(uuid, date, numeric, boolean, uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- Dispatch helpers (service role only — called by the dispatch-reminders
-- Edge Function, never from the browser).
-- -----------------------------------------------------------------------------

create or replace function public.claim_due_reminders(p_limit integer default 100)
returns table (
  id uuid,
  user_id uuid,
  bill_id uuid,
  kind text,
  title text,
  notes text,
  remind_at timestamptz,
  offset_days integer,
  bill_amount numeric,
  bill_currency text,
  bill_due_date date,
  push_enabled boolean
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Anything more than two days late is no longer useful as a push.
  update public.bill_reminders r
  set status = 'skipped', last_error = 'Expired before delivery'
  where r.status = 'pending' and r.remind_at < now() - interval '2 days';

  return query
  with due as (
    select r.id
    from public.bill_reminders r
    where (r.status = 'pending' and r.remind_at <= now())
       or (r.status = 'processing' and r.updated_at < now() - interval '10 minutes' and r.attempts < 5)
    order by r.remind_at
    limit greatest(least(p_limit, 500), 1)
    for update skip locked
  ),
  claimed as (
    update public.bill_reminders r
    set status = 'processing', attempts = r.attempts + 1
    from due
    where r.id = due.id
    returning r.*
  )
  select c.id, c.user_id, c.bill_id, c.kind, c.title, c.notes, c.remind_at, c.offset_days,
         b.amount, b.currency, b.due_date, coalesce(s.push_enabled, false)
  from claimed c
  left join public.bills b on b.id = c.bill_id
  left join public.app_settings s on s.user_id = c.user_id;
end;
$$;

create or replace function public.finalize_reminder(p_id uuid, p_status text, p_error text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.bill_reminders;
  v_step interval;
begin
  if p_status not in ('sent', 'failed', 'pending') then
    raise exception 'invalid status %', p_status;
  end if;

  update public.bill_reminders
  set status = p_status,
      sent_at = case when p_status = 'sent' then now() else sent_at end,
      last_error = left(p_error, 500)
  where id = p_id
  returning * into r;

  if found and p_status = 'sent' and r.kind = 'standalone' and r.recurrence <> 'none' then
    v_step := case r.recurrence
      when 'daily' then interval '1 day'
      when 'weekly' then interval '7 days'
      when 'monthly' then interval '1 month'
      else interval '1 year' end;
    insert into public.bill_reminders (user_id, kind, title, notes, remind_at, recurrence)
    values (r.user_id, 'standalone', r.title, r.notes, r.remind_at + v_step, r.recurrence);
  end if;
end;
$$;

create or replace function public.due_bible_reminders()
returns table (user_id uuid, local_date date, push_enabled boolean, content_language text)
language sql
stable
security definer
set search_path = ''
as $$
  select s.user_id, (now() at time zone p.timezone)::date, s.push_enabled, s.content_language
  from public.app_settings s
  join public.profiles p on p.id = s.user_id
  where s.bible_reminder_enabled
    and ((now() at time zone p.timezone)::time - s.bible_reminder_time) between interval '0' and interval '3 hours'
    and not exists (
      select 1 from public.notifications n
      where n.user_id = s.user_id
        and n.dedupe_key = 'bible:' || ((now() at time zone p.timezone)::date)::text
    );
$$;

revoke all on function public.claim_due_reminders(integer) from public, anon, authenticated;
revoke all on function public.finalize_reminder(uuid, text, text) from public, anon, authenticated;
revoke all on function public.due_bible_reminders() from public, anon, authenticated;
grant execute on function public.claim_due_reminders(integer) to service_role;
grant execute on function public.finalize_reminder(uuid, text, text) to service_role;
grant execute on function public.due_bible_reminders() to service_role;

-- Snooze/complete helpers callable by the owner.
create or replace function public.snooze_reminder(p_id uuid, p_minutes integer default 60)
returns void
language sql
security invoker
set search_path = ''
as $$
  update public.bill_reminders
  set remind_at = now() + make_interval(mins => greatest(least(p_minutes, 10080), 5)),
      status = 'pending',
      attempts = 0
  where id = p_id and user_id = auth.uid() and status in ('pending', 'sent', 'failed', 'skipped');
$$;

grant execute on function public.snooze_reminder(uuid, integer) to authenticated;

alter publication supabase_realtime add table public.notifications, public.bill_reminders;
