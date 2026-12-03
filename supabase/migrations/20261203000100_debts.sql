-- =============================================================================
-- Personal Life OS — Borrowed & lent money
-- debts (money borrowed from, or lent to, a person or institution),
-- debt_entries (repayments and further amounts), balances derived from the
-- entries, auto-settle, due-date reminders through the existing reminder
-- pipeline, and add_debt_entry(), which records a repayment and (optionally)
-- the matching expense in Finance atomically.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- debts
-- -----------------------------------------------------------------------------

create table public.debts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  direction text not null default 'borrowed' check (direction in ('borrowed', 'lent')),
  counterparty text not null check (char_length(btrim(counterparty)) between 1 and 120),
  debt_type text not null default 'personal'
    check (debt_type in ('personal', 'bank_loan', 'gold_loan', 'credit_card', 'other')),
  principal numeric(14, 2) not null check (principal > 0 and principal < 1000000000000),
  currency text not null default 'INR' check (currency ~ '^[A-Z]{3}$'),
  interest_rate numeric(6, 3) check (interest_rate >= 0 and interest_rate <= 100),
  interest_period text not null default 'year' check (interest_period in ('month', 'year')),
  installment_amount numeric(14, 2) check (installment_amount > 0 and installment_amount < 1000000000000),
  started_on date not null default current_date,
  due_date date,
  reminders_enabled boolean not null default true,
  reminder_offsets integer[] not null default '{0,3}'
    check (cardinality(reminder_offsets) <= 10 and 0 <= all (reminder_offsets) and 60 >= all (reminder_offsets)),
  notes text check (char_length(notes) <= 1000),
  status text not null default 'active' check (status in ('active', 'settled')),
  settled_on date,
  -- Derived from debt_entries by debts_derive_balance() on every write; values
  -- sent by clients are overwritten.
  additional_amount numeric(14, 2) not null default 0,
  repaid_amount numeric(14, 2) not null default 0,
  interest_paid numeric(14, 2) not null default 0,
  outstanding numeric(14, 2) not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id),
  constraint debts_due_after_start check (due_date is null or due_date >= started_on)
);

create index debts_user_status_idx on public.debts (user_id, status, direction);
create index debts_user_due_idx on public.debts (user_id, due_date) where status = 'active';

create trigger debts_set_updated_at
  before update on public.debts
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- debt_entries: repayments (optionally split into principal + interest) and
-- additions (borrowed or lent more). transaction_id links the expense that
-- add_debt_entry() recorded in Finance, if any.
-- -----------------------------------------------------------------------------

create table public.debt_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  debt_id uuid not null,
  entry_type text not null check (entry_type in ('repayment', 'addition')),
  amount numeric(14, 2) not null check (amount > 0 and amount < 1000000000000),
  interest_amount numeric(14, 2) not null default 0 check (interest_amount >= 0),
  entry_on date not null default current_date,
  note text check (char_length(note) <= 300),
  transaction_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (user_id, debt_id) references public.debts (user_id, id) on delete cascade,
  foreign key (user_id, transaction_id)
    references public.transactions (user_id, id) on delete set null (transaction_id),
  constraint debt_entries_interest
    check (interest_amount <= amount and (entry_type = 'repayment' or interest_amount = 0))
);

create index debt_entries_debt_idx on public.debt_entries (debt_id, entry_on desc, created_at desc);
create index debt_entries_user_date_idx on public.debt_entries (user_id, entry_on);
create unique index debt_entries_transaction_key on public.debt_entries (transaction_id) where transaction_id is not null;

create trigger debt_entries_set_updated_at
  before update on public.debt_entries
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- Balances: recomputed from the entries on every insert/update of a debt.
--   outstanding = principal + additions - (repayments - interest portion)
-- A debt settles itself when nothing is outstanding, and reopens when the
-- balance goes up again (more borrowed, or a repayment was removed).
-- -----------------------------------------------------------------------------

create or replace function public.debts_derive_balance()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  select
    coalesce(sum(e.amount) filter (where e.entry_type = 'addition'), 0),
    coalesce(sum(e.amount) filter (where e.entry_type = 'repayment'), 0),
    coalesce(sum(e.interest_amount) filter (where e.entry_type = 'repayment'), 0)
  into new.additional_amount, new.repaid_amount, new.interest_paid
  from public.debt_entries e
  where e.debt_id = new.id;

  new.outstanding := new.principal + new.additional_amount - (new.repaid_amount - new.interest_paid);

  if new.outstanding <= 0 then
    if new.status = 'active' then
      new.status := 'settled';
    end if;
  elsif tg_op = 'UPDATE' then
    if new.status = 'settled' and old.status = 'settled' and new.outstanding > old.outstanding then
      new.status := 'active';
    end if;
  end if;

  if new.status = 'settled' then
    new.settled_on := coalesce(
      new.settled_on,
      (select max(e.entry_on) from public.debt_entries e where e.debt_id = new.id and e.entry_type = 'repayment'),
      current_date
    );
  else
    new.settled_on := null;
  end if;
  return new;
end;
$$;

create trigger debts_derive_balance
  before insert or update on public.debts
  for each row execute function public.debts_derive_balance();

create or replace function public.debt_entries_sync()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- A no-op update re-runs debts_derive_balance(), which recomputes the totals.
  if tg_op in ('INSERT', 'UPDATE') then
    update public.debts set outstanding = outstanding where id = new.debt_id;
  end if;
  if tg_op = 'DELETE' then
    update public.debts set outstanding = outstanding where id = old.debt_id;
  elsif tg_op = 'UPDATE' then
    if old.debt_id is distinct from new.debt_id then
      update public.debts set outstanding = outstanding where id = old.debt_id;
    end if;
  end if;

  -- Removing a repayment also removes the expense it created. When the whole
  -- debt is being deleted, the expense history in Finance is kept.
  if tg_op = 'DELETE' then
    if old.transaction_id is not null and exists (select 1 from public.debts d where d.id = old.debt_id) then
      delete from public.transactions t where t.id = old.transaction_id and t.user_id = old.user_id;
    end if;
  end if;
  return null;
end;
$$;

create trigger debt_entries_sync
  after insert or update or delete on public.debt_entries
  for each row execute function public.debt_entries_sync();

-- -----------------------------------------------------------------------------
-- Row Level Security
-- -----------------------------------------------------------------------------

do $$
declare
  t text;
begin
  foreach t in array array['debts', 'debt_entries'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy %I on public.%I for select to authenticated using ((select auth.uid()) = user_id)',
      t || '_select_own', t);
    execute format(
      'create policy %I on public.%I for insert to authenticated with check ((select auth.uid()) = user_id)',
      t || '_insert_own', t);
    execute format(
      'create policy %I on public.%I for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)',
      t || '_update_own', t);
    execute format(
      'create policy %I on public.%I for delete to authenticated using ((select auth.uid()) = user_id)',
      t || '_delete_own', t);
  end loop;
end;
$$;

-- -----------------------------------------------------------------------------
-- add_debt_entry: records a repayment or addition. For a repayment of money
-- you borrowed, it can also record the expense (category "EMI & Loans") in
-- the same transaction. Runs as the caller, so RLS applies.
-- -----------------------------------------------------------------------------

create or replace function public.add_debt_entry(
  p_debt_id uuid,
  p_entry_type text,
  p_amount numeric,
  p_entry_on date default current_date,
  p_interest numeric default 0,
  p_note text default null,
  p_record_expense boolean default false,
  p_payment_method_id uuid default null,
  p_id uuid default null
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  d public.debts;
  v_id uuid := coalesce(p_id, gen_random_uuid());
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_category uuid;
  v_tx uuid;
begin
  select * into d from public.debts where id = p_debt_id and user_id = auth.uid() for update;
  if not found then
    raise exception 'Record not found' using errcode = 'P0002';
  end if;

  if p_record_expense and p_entry_type = 'repayment' and d.direction = 'borrowed' then
    select c.id into v_category
    from public.expense_categories c
    where c.user_id = d.user_id and c.kind = 'expense' and not c.archived and lower(c.name) = 'emi & loans'
    limit 1;

    insert into public.transactions (
      user_id, amount, currency, category_id, payment_method_id, merchant, description, notes, spent_on, origin
    ) values (
      d.user_id, p_amount, d.currency, v_category, p_payment_method_id, d.counterparty,
      'Loan repayment', v_note, coalesce(p_entry_on, current_date), 'manual'
    )
    returning id into v_tx;
  end if;

  insert into public.debt_entries (id, user_id, debt_id, entry_type, amount, interest_amount, entry_on, note, transaction_id)
  values (
    v_id, d.user_id, d.id, p_entry_type, p_amount, coalesce(p_interest, 0),
    coalesce(p_entry_on, current_date), v_note, v_tx
  );
  return v_id;
end;
$$;

revoke all on function public.add_debt_entry(uuid, text, numeric, date, numeric, text, boolean, uuid, uuid) from public, anon;
grant execute on function public.add_debt_entry(uuid, text, numeric, date, numeric, text, boolean, uuid, uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- Due-date reminders. Debt reminders are standalone reminders linked through
-- bill_reminders.debt_id, so the dispatch, snooze and notification centre
-- code paths are shared with bills.
-- -----------------------------------------------------------------------------

alter table public.bill_reminders add column debt_id uuid;
alter table public.bill_reminders
  add constraint bill_reminders_debt_fk foreign key (user_id, debt_id)
    references public.debts (user_id, id) on delete cascade,
  add constraint bill_reminders_debt_standalone check (debt_id is null or kind = 'standalone');
create unique index bill_reminders_debt_key on public.bill_reminders (debt_id, remind_at) where debt_id is not null;

create or replace function public.schedule_debt_reminders(p_debt_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  d public.debts;
  v_tz text;
  v_time time;
  v_off integer;
  v_at timestamptz;
  v_title text;
begin
  select * into d from public.debts where id = p_debt_id;
  if not found then
    return;
  end if;

  -- Drop the previous schedule (sent rows are kept as history).
  update public.bill_reminders
  set status = 'cancelled'
  where debt_id = d.id and status = 'pending';

  if d.status <> 'active' or not d.reminders_enabled or d.due_date is null then
    return;
  end if;

  select p.timezone into v_tz from public.profiles p where p.id = d.user_id;
  select s.bill_reminder_time into v_time from public.app_settings s where s.user_id = d.user_id;
  v_tz := coalesce(v_tz, 'Asia/Kolkata');
  v_time := coalesce(v_time, '09:00'::time);
  v_title := case d.direction when 'borrowed' then 'Repay ' else 'Collect from ' end || d.counterparty;

  foreach v_off in array d.reminder_offsets loop
    v_at := ((d.due_date - v_off)::timestamp + v_time) at time zone v_tz;
    if v_at > now() - interval '6 hours' then
      insert into public.bill_reminders (user_id, debt_id, kind, title, remind_at, offset_days)
      values (d.user_id, d.id, 'standalone', v_title, v_at, v_off)
      on conflict (debt_id, remind_at) where debt_id is not null
      do update set
        status = case when public.bill_reminders.status = 'cancelled' then 'pending' else public.bill_reminders.status end,
        title = excluded.title,
        offset_days = excluded.offset_days;
    end if;
  end loop;
end;
$$;

revoke all on function public.schedule_debt_reminders(uuid) from public, anon, authenticated;

create or replace function public.debts_schedule_reminders()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.schedule_debt_reminders(new.id);
  return null;
end;
$$;

create trigger debts_schedule_reminders_insert
  after insert on public.debts
  for each row execute function public.debts_schedule_reminders();

create trigger debts_schedule_reminders_update
  after update on public.debts
  for each row
  when (
    old.due_date is distinct from new.due_date
    or old.reminder_offsets is distinct from new.reminder_offsets
    or old.reminders_enabled is distinct from new.reminders_enabled
    or old.status is distinct from new.status
    or old.counterparty is distinct from new.counterparty
    or old.direction is distinct from new.direction
  )
  execute function public.debts_schedule_reminders();

-- Changing the default reminder time or time zone reschedules unpaid bills
-- and active debts.
create or replace function public.reschedule_user_reminders()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid;
  v_id uuid;
begin
  if tg_table_name = 'profiles' then
    v_user := new.id;
  else
    v_user := new.user_id;
  end if;

  for v_id in select id from public.bills where user_id = v_user and status = 'unpaid' and due_date is not null loop
    perform public.schedule_bill_reminders(v_id);
  end loop;
  for v_id in select id from public.debts where user_id = v_user and status = 'active' and due_date is not null loop
    perform public.schedule_debt_reminders(v_id);
  end loop;
  return null;
end;
$$;

-- claim_due_reminders also returns the linked debt so the dispatcher can show
-- the live outstanding amount. The return type changes, so drop + recreate.
drop function public.claim_due_reminders(integer);

create function public.claim_due_reminders(p_limit integer default 100)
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
  push_enabled boolean,
  debt_id uuid,
  debt_direction text,
  debt_outstanding numeric,
  debt_currency text,
  debt_due_date date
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
         b.amount, b.currency, b.due_date, coalesce(s.push_enabled, false),
         c.debt_id, d.direction, d.outstanding, d.currency, d.due_date
  from claimed c
  left join public.bills b on b.id = c.bill_id
  left join public.debts d on d.id = c.debt_id
  left join public.app_settings s on s.user_id = c.user_id;
end;
$$;

revoke all on function public.claim_due_reminders(integer) from public, anon, authenticated;
grant execute on function public.claim_due_reminders(integer) to service_role;

-- -----------------------------------------------------------------------------
-- Realtime: live updates across devices
-- -----------------------------------------------------------------------------

alter publication supabase_realtime add table public.debts, public.debt_entries;
