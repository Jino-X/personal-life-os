-- =============================================================================
-- Personal Life OS — Phase 3: bills + AI bill extraction
-- bills table, transaction ↔ bill link, duplicate detection and the private
-- `bills` Storage bucket (owner-only access by folder = user id).
-- Reminder scheduling for bills is added in phase 4.
-- =============================================================================

create table public.bills (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 160),
  merchant text check (char_length(merchant) <= 160),
  bill_number text check (char_length(bill_number) <= 80),
  bill_type text not null default 'other' check (bill_type in (
    'electricity', 'internet', 'phone', 'rent', 'credit_card', 'subscription', 'water', 'gas',
    'insurance', 'loan', 'shopping', 'food', 'medical', 'education', 'other', 'custom'
  )),
  amount numeric(14, 2) check (amount is null or (amount >= 0 and amount < 1000000000000)),
  subtotal numeric(14, 2) check (subtotal is null or (subtotal >= 0 and subtotal < 1000000000000)),
  tax_amount numeric(14, 2) check (tax_amount is null or (tax_amount >= 0 and tax_amount < 1000000000000)),
  currency text not null default 'INR' check (currency ~ '^[A-Z]{3}$'),
  bill_date date,
  due_date date,
  status text not null default 'unpaid' check (status in ('unpaid', 'paid', 'cancelled')),
  paid_on date,
  category_id uuid,
  transaction_id uuid,
  description text check (char_length(description) <= 1000),
  recurrence text not null default 'none' check (recurrence in ('none', 'weekly', 'monthly', 'quarterly', 'yearly')),
  reminders_enabled boolean not null default true,
  reminder_offsets integer[] not null default '{0,1,3}'
    check (cardinality(reminder_offsets) <= 10 and 0 <= all (reminder_offsets) and 60 >= all (reminder_offsets)),
  reminder_time time,
  attachment_path text check (char_length(attachment_path) <= 512),
  attachment_mime text check (char_length(attachment_mime) <= 100),
  attachment_size integer check (attachment_size is null or attachment_size between 0 and 10485760),
  ocr_text text check (char_length(ocr_text) <= 20000),
  extraction jsonb,
  extraction_source text check (extraction_source in ('webllm', 'heuristic', 'manual')),
  needs_review boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id),
  constraint bills_paid_has_date check (status <> 'paid' or paid_on is not null),
  foreign key (user_id, category_id)
    references public.expense_categories (user_id, id) on delete set null (category_id),
  foreign key (user_id, transaction_id)
    references public.transactions (user_id, id) on delete set null (transaction_id)
);

create index bills_user_due_idx on public.bills (user_id, status, due_date);
create index bills_user_created_idx on public.bills (user_id, created_at desc);
create index bills_user_number_idx on public.bills (user_id, lower(bill_number)) where bill_number is not null;

create trigger bills_set_updated_at
  before update on public.bills
  for each row execute function public.set_updated_at();

alter table public.bills enable row level security;
create policy "bills_select_own" on public.bills for select to authenticated using ((select auth.uid()) = user_id);
create policy "bills_insert_own" on public.bills for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "bills_update_own" on public.bills for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "bills_delete_own" on public.bills for delete to authenticated using ((select auth.uid()) = user_id);

-- Expenses created from a bill link back to it.
alter table public.transactions add column bill_id uuid;
alter table public.transactions
  add constraint transactions_bill_fk foreign key (user_id, bill_id)
  references public.bills (user_id, id) on delete set null (bill_id);
create index transactions_bill_idx on public.transactions (bill_id) where bill_id is not null;

-- -----------------------------------------------------------------------------
-- Duplicate detection: same bill number + merchant, or same merchant + date +
-- amount. Used before saving an extracted bill (soft check; the user decides).
-- -----------------------------------------------------------------------------

create or replace function public.find_bill_duplicates(
  p_merchant text,
  p_bill_number text default null,
  p_bill_date date default null,
  p_amount numeric default null,
  p_exclude uuid default null
)
returns table (
  id uuid,
  title text,
  merchant text,
  bill_number text,
  bill_date date,
  amount numeric,
  status text,
  match_reason text
)
language sql
stable
security invoker
set search_path = ''
as $$
  select b.id, b.title, b.merchant, b.bill_number, b.bill_date, b.amount, b.status,
         case
           when p_bill_number is not null and lower(btrim(b.bill_number)) = lower(btrim(p_bill_number))
             then 'Same bill number'
           else 'Same merchant, date and amount'
         end
  from public.bills b
  where b.user_id = auth.uid()
    and (p_exclude is null or b.id <> p_exclude)
    and b.status <> 'cancelled'
    and (
      (
        nullif(btrim(p_bill_number), '') is not null
        and lower(btrim(b.bill_number)) = lower(btrim(p_bill_number))
        and (
          p_merchant is null or b.merchant is null
          or lower(b.merchant) like '%' || lower(left(btrim(p_merchant), 12)) || '%'
          or lower(p_merchant) like '%' || lower(left(btrim(b.merchant), 12)) || '%'
        )
      )
      or (
        p_merchant is not null and p_bill_date is not null and p_amount is not null
        and lower(btrim(b.merchant)) = lower(btrim(p_merchant))
        and b.bill_date = p_bill_date
        and b.amount = p_amount
      )
    )
  order by b.created_at desc
  limit 5;
$$;

grant execute on function public.find_bill_duplicates(text, text, date, numeric, uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- Storage: private `bills` bucket. Objects live under <user_id>/<bill_id>/file.
-- -----------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'bills',
  'bills',
  false,
  10485760,
  array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create policy "bills_objects_select_own" on storage.objects for select to authenticated
  using (bucket_id = 'bills' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "bills_objects_insert_own" on storage.objects for insert to authenticated
  with check (bucket_id = 'bills' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "bills_objects_update_own" on storage.objects for update to authenticated
  using (bucket_id = 'bills' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'bills' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "bills_objects_delete_own" on storage.objects for delete to authenticated
  using (bucket_id = 'bills' and (storage.foldername(name))[1] = (select auth.uid())::text);

alter publication supabase_realtime add table public.bills;
