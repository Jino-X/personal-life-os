-- =============================================================================
-- Personal Life OS — Phase 2: finance
-- expense_categories, payment_methods, income, transactions, budgets,
-- savings_goals, savings_contributions, ledger view and reporting functions.
--
-- Cross-table references use composite (user_id, id) foreign keys so a row can
-- only point at rows owned by the same user, even though FK checks bypass RLS.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- expense_categories (kind = expense | income)
-- -----------------------------------------------------------------------------

create table public.expense_categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  kind text not null default 'expense' check (kind in ('expense', 'income')),
  icon text not null default 'tag' check (char_length(icon) <= 40),
  color text not null default '#94a3b8' check (color ~ '^#[0-9a-fA-F]{6}$'),
  is_default boolean not null default false,
  archived boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id)
);

create unique index expense_categories_user_kind_name_key
  on public.expense_categories (user_id, kind, lower(name));
create index expense_categories_user_kind_idx on public.expense_categories (user_id, kind, archived);

create trigger expense_categories_set_updated_at
  before update on public.expense_categories
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- payment_methods
-- -----------------------------------------------------------------------------

create table public.payment_methods (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  method_type text not null default 'other'
    check (method_type in ('cash', 'upi', 'debit_card', 'credit_card', 'net_banking', 'wallet', 'bank_transfer', 'other')),
  is_default boolean not null default false,
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id)
);

create unique index payment_methods_user_name_key on public.payment_methods (user_id, lower(name));

create trigger payment_methods_set_updated_at
  before update on public.payment_methods
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- transactions (expenses)
-- -----------------------------------------------------------------------------

create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  amount numeric(14, 2) not null check (amount > 0 and amount < 1000000000000),
  currency text not null default 'INR' check (currency ~ '^[A-Z]{3}$'),
  category_id uuid,
  payment_method_id uuid,
  merchant text check (char_length(merchant) <= 120),
  description text check (char_length(description) <= 500),
  notes text check (char_length(notes) <= 2000),
  tags text[] not null default '{}' check (cardinality(tags) <= 20),
  spent_on date not null default current_date,
  origin text not null default 'manual' check (origin in ('manual', 'bill', 'voice', 'import', 'offline')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id),
  foreign key (user_id, category_id)
    references public.expense_categories (user_id, id) on delete set null (category_id),
  foreign key (user_id, payment_method_id)
    references public.payment_methods (user_id, id) on delete set null (payment_method_id)
);

create index transactions_user_date_idx on public.transactions (user_id, spent_on desc, created_at desc);
create index transactions_user_category_idx on public.transactions (user_id, category_id);

create trigger transactions_set_updated_at
  before update on public.transactions
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- income
-- -----------------------------------------------------------------------------

create table public.income (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  amount numeric(14, 2) not null check (amount > 0 and amount < 1000000000000),
  currency text not null default 'INR' check (currency ~ '^[A-Z]{3}$'),
  source text not null check (char_length(btrim(source)) between 1 and 120),
  category_id uuid,
  payment_method_id uuid,
  description text check (char_length(description) <= 500),
  notes text check (char_length(notes) <= 2000),
  received_on date not null default current_date,
  recurrence text not null default 'none' check (recurrence in ('none', 'weekly', 'monthly', 'yearly')),
  origin text not null default 'manual' check (origin in ('manual', 'voice', 'import', 'offline')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id),
  foreign key (user_id, category_id)
    references public.expense_categories (user_id, id) on delete set null (category_id),
  foreign key (user_id, payment_method_id)
    references public.payment_methods (user_id, id) on delete set null (payment_method_id)
);

create index income_user_date_idx on public.income (user_id, received_on desc, created_at desc);

create trigger income_set_updated_at
  before update on public.income
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- budgets (category_id null = overall budget)
-- -----------------------------------------------------------------------------

create table public.budgets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  category_id uuid,
  amount numeric(14, 2) not null check (amount > 0 and amount < 1000000000000),
  period text not null default 'monthly' check (period in ('monthly', 'yearly')),
  alert_threshold integer not null default 80 check (alert_threshold between 1 and 100),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (user_id, category_id)
    references public.expense_categories (user_id, id) on delete cascade
);

create unique index budgets_user_category_period_key
  on public.budgets (user_id, coalesce(category_id, '00000000-0000-0000-0000-000000000000'::uuid), period);

create trigger budgets_set_updated_at
  before update on public.budgets
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- savings_goals + savings_contributions
-- -----------------------------------------------------------------------------

create table public.savings_goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  target_amount numeric(14, 2) not null check (target_amount > 0 and target_amount < 1000000000000),
  current_amount numeric(14, 2) not null default 0,
  currency text not null default 'INR' check (currency ~ '^[A-Z]{3}$'),
  target_date date,
  icon text not null default 'piggy-bank' check (char_length(icon) <= 40),
  color text not null default '#5eead4' check (color ~ '^#[0-9a-fA-F]{6}$'),
  status text not null default 'active' check (status in ('active', 'completed', 'archived')),
  notes text check (char_length(notes) <= 1000),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id)
);

create index savings_goals_user_status_idx on public.savings_goals (user_id, status);

create trigger savings_goals_set_updated_at
  before update on public.savings_goals
  for each row execute function public.set_updated_at();

create table public.savings_contributions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  goal_id uuid not null,
  amount numeric(14, 2) not null check (amount <> 0 and abs(amount) < 1000000000000),
  contributed_on date not null default current_date,
  note text check (char_length(note) <= 300),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (user_id, goal_id) references public.savings_goals (user_id, id) on delete cascade
);

create index savings_contributions_goal_idx on public.savings_contributions (goal_id, contributed_on desc);
create index savings_contributions_user_date_idx on public.savings_contributions (user_id, contributed_on);

create trigger savings_contributions_set_updated_at
  before update on public.savings_contributions
  for each row execute function public.set_updated_at();

-- Keeps savings_goals.current_amount = sum(contributions) and auto-completes goals.
create or replace function public.sync_savings_goal_amount()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_goal uuid := coalesce(new.goal_id, old.goal_id);
  v_total numeric(14, 2);
begin
  select coalesce(sum(amount), 0) into v_total
  from public.savings_contributions where goal_id = v_goal;

  update public.savings_goals g
  set current_amount = v_total,
      status = case
        when g.status = 'active' and v_total >= g.target_amount then 'completed'
        when g.status = 'completed' and v_total < g.target_amount then 'active'
        else g.status end,
      completed_at = case
        when g.status = 'active' and v_total >= g.target_amount then now()
        when v_total < g.target_amount then null
        else g.completed_at end
  where g.id = v_goal;

  if tg_op = 'UPDATE' and old.goal_id is distinct from new.goal_id then
    update public.savings_goals
    set current_amount = (select coalesce(sum(amount), 0) from public.savings_contributions where goal_id = old.goal_id)
    where id = old.goal_id;
  end if;
  return null;
end;
$$;

create trigger savings_contributions_sync_goal
  after insert or update or delete on public.savings_contributions
  for each row execute function public.sync_savings_goal_amount();

-- -----------------------------------------------------------------------------
-- Row Level Security: every row belongs to exactly one user
-- -----------------------------------------------------------------------------

do $$
declare
  t text;
begin
  foreach t in array array[
    'expense_categories', 'payment_methods', 'transactions', 'income',
    'budgets', 'savings_goals', 'savings_contributions'
  ] loop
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
-- Ledger view: unified income + expense history (RLS of base tables applies)
-- -----------------------------------------------------------------------------

create view public.ledger
with (security_invoker = true) as
select
  t.id,
  t.user_id,
  'expense'::text as kind,
  t.amount,
  t.currency,
  t.spent_on as occurred_on,
  coalesce(nullif(t.merchant, ''), nullif(t.description, ''), 'Expense') as title,
  t.merchant,
  t.description,
  t.notes,
  t.tags,
  t.origin,
  t.category_id,
  c.name as category_name,
  c.color as category_color,
  c.icon as category_icon,
  t.payment_method_id,
  pm.name as payment_method_name,
  t.created_at
from public.transactions t
left join public.expense_categories c on c.id = t.category_id
left join public.payment_methods pm on pm.id = t.payment_method_id
union all
select
  i.id,
  i.user_id,
  'income'::text,
  i.amount,
  i.currency,
  i.received_on,
  i.source,
  null::text,
  i.description,
  i.notes,
  '{}'::text[],
  i.origin,
  i.category_id,
  c.name,
  c.color,
  c.icon,
  i.payment_method_id,
  pm.name,
  i.created_at
from public.income i
left join public.expense_categories c on c.id = i.category_id
left join public.payment_methods pm on pm.id = i.payment_method_id;

-- -----------------------------------------------------------------------------
-- Reporting functions (SECURITY INVOKER: RLS applies to the caller)
-- -----------------------------------------------------------------------------

create or replace function public.finance_totals(p_from date, p_to date)
returns table (income numeric, expenses numeric)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    (select coalesce(sum(amount), 0) from public.income
      where user_id = auth.uid() and received_on between p_from and p_to),
    (select coalesce(sum(amount), 0) from public.transactions
      where user_id = auth.uid() and spent_on between p_from and p_to);
$$;

create or replace function public.finance_monthly(p_months integer default 12, p_until date default current_date)
returns table (month date, income numeric, expenses numeric)
language sql
stable
security invoker
set search_path = ''
as $$
  with months as (
    select (date_trunc('month', p_until) - make_interval(months => g))::date as month
    from generate_series(0, greatest(least(p_months, 60), 1) - 1) as g
  ),
  inc as (
    select date_trunc('month', received_on)::date as month, sum(amount) as total
    from public.income
    where user_id = auth.uid()
      and received_on >= (select min(month) from months)
      and received_on < (date_trunc('month', p_until) + interval '1 month')::date
    group by 1
  ),
  exp as (
    select date_trunc('month', spent_on)::date as month, sum(amount) as total
    from public.transactions
    where user_id = auth.uid()
      and spent_on >= (select min(month) from months)
      and spent_on < (date_trunc('month', p_until) + interval '1 month')::date
    group by 1
  )
  select m.month, coalesce(inc.total, 0), coalesce(exp.total, 0)
  from months m
  left join inc on inc.month = m.month
  left join exp on exp.month = m.month
  order by m.month;
$$;

create or replace function public.finance_category_breakdown(p_from date, p_to date, p_kind text default 'expense')
returns table (category_id uuid, name text, color text, icon text, total numeric, entries bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  with rows as (
    select category_id, amount from public.transactions
      where p_kind = 'expense' and user_id = auth.uid() and spent_on between p_from and p_to
    union all
    select category_id, amount from public.income
      where p_kind = 'income' and user_id = auth.uid() and received_on between p_from and p_to
  )
  select r.category_id,
         coalesce(c.name, 'Uncategorised'),
         coalesce(c.color, '#94a3b8'),
         coalesce(c.icon, 'tag'),
         sum(r.amount),
         count(*)
  from rows r
  left join public.expense_categories c on c.id = r.category_id
  group by r.category_id, c.name, c.color, c.icon
  order by sum(r.amount) desc;
$$;

create or replace function public.budget_status(p_on date default current_date)
returns table (
  budget_id uuid,
  category_id uuid,
  name text,
  color text,
  period text,
  amount numeric,
  spent numeric,
  alert_threshold integer
)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    b.id,
    b.category_id,
    coalesce(c.name, 'All spending'),
    coalesce(c.color, '#5eead4'),
    b.period,
    b.amount,
    coalesce((
      select sum(t.amount) from public.transactions t
      where t.user_id = b.user_id
        and (b.category_id is null or t.category_id = b.category_id)
        and t.spent_on >= case when b.period = 'monthly'
                               then date_trunc('month', p_on)::date
                               else date_trunc('year', p_on)::date end
        and t.spent_on <= case when b.period = 'monthly'
                               then (date_trunc('month', p_on) + interval '1 month - 1 day')::date
                               else (date_trunc('year', p_on) + interval '1 year - 1 day')::date end
    ), 0),
    b.alert_threshold
  from public.budgets b
  left join public.expense_categories c on c.id = b.category_id
  where b.user_id = auth.uid() and b.active
  order by b.category_id is not null, coalesce(c.name, '');
$$;

create or replace function public.savings_trend(p_months integer default 12)
returns table (month date, contributed numeric, cumulative numeric)
language sql
stable
security invoker
set search_path = ''
as $$
  with months as (
    select (date_trunc('month', current_date) - make_interval(months => g))::date as month
    from generate_series(0, greatest(least(p_months, 60), 1) - 1) as g
  ),
  monthly as (
    select date_trunc('month', contributed_on)::date as month, sum(amount) as total
    from public.savings_contributions
    where user_id = auth.uid()
    group by 1
  ),
  before_window as (
    select coalesce(sum(amount), 0) as total
    from public.savings_contributions
    where user_id = auth.uid() and contributed_on < (select min(month) from months)
  )
  select m.month,
         coalesce(mo.total, 0),
         (select total from before_window)
           + sum(coalesce(mo.total, 0)) over (order by m.month rows between unbounded preceding and current row)
  from months m
  left join monthly mo on mo.month = m.month
  order by m.month;
$$;

grant execute on function
  public.finance_totals(date, date),
  public.finance_monthly(integer, date),
  public.finance_category_breakdown(date, date, text),
  public.budget_status(date),
  public.savings_trend(integer)
to authenticated;

-- -----------------------------------------------------------------------------
-- Default categories + payment methods for new (and existing) users
-- -----------------------------------------------------------------------------

create or replace function public.seed_finance_defaults(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.expense_categories (user_id, name, kind, icon, color, is_default, sort_order)
  values
    (p_user_id, 'Groceries', 'expense', 'shopping-basket', '#34d399', true, 1),
    (p_user_id, 'Food & Dining', 'expense', 'utensils', '#fb923c', true, 2),
    (p_user_id, 'Transport', 'expense', 'bus', '#60a5fa', true, 3),
    (p_user_id, 'Fuel', 'expense', 'fuel', '#f59e0b', true, 4),
    (p_user_id, 'Shopping', 'expense', 'shopping-bag', '#f472b6', true, 5),
    (p_user_id, 'Utilities', 'expense', 'zap', '#facc15', true, 6),
    (p_user_id, 'Rent', 'expense', 'home', '#a78bfa', true, 7),
    (p_user_id, 'Internet & Phone', 'expense', 'wifi', '#38bdf8', true, 8),
    (p_user_id, 'Health', 'expense', 'heart-pulse', '#f87171', true, 9),
    (p_user_id, 'Education', 'expense', 'graduation-cap', '#818cf8', true, 10),
    (p_user_id, 'Entertainment', 'expense', 'clapperboard', '#e879f9', true, 11),
    (p_user_id, 'Travel', 'expense', 'plane', '#2dd4bf', true, 12),
    (p_user_id, 'Subscriptions', 'expense', 'repeat', '#c084fc', true, 13),
    (p_user_id, 'Insurance', 'expense', 'shield', '#94a3b8', true, 14),
    (p_user_id, 'EMI & Loans', 'expense', 'landmark', '#fb7185', true, 15),
    (p_user_id, 'Credit Card Bill', 'expense', 'credit-card', '#f43f5e', true, 16),
    (p_user_id, 'Personal Care', 'expense', 'sparkles', '#fda4af', true, 17),
    (p_user_id, 'Gifts & Donations', 'expense', 'gift', '#4ade80', true, 18),
    (p_user_id, 'Other', 'expense', 'tag', '#9ca3af', true, 99),
    (p_user_id, 'Salary', 'income', 'briefcase', '#34d399', true, 1),
    (p_user_id, 'Freelance', 'income', 'laptop', '#60a5fa', true, 2),
    (p_user_id, 'Business', 'income', 'store', '#f59e0b', true, 3),
    (p_user_id, 'Investments', 'income', 'trending-up', '#a78bfa', true, 4),
    (p_user_id, 'Interest', 'income', 'percent', '#2dd4bf', true, 5),
    (p_user_id, 'Rental Income', 'income', 'home', '#f472b6', true, 6),
    (p_user_id, 'Refunds', 'income', 'undo-2', '#38bdf8', true, 7),
    (p_user_id, 'Gifts', 'income', 'gift', '#4ade80', true, 8),
    (p_user_id, 'Other Income', 'income', 'tag', '#9ca3af', true, 99)
  on conflict do nothing;

  insert into public.payment_methods (user_id, name, method_type, is_default)
  values
    (p_user_id, 'UPI', 'upi', true),
    (p_user_id, 'Cash', 'cash', true),
    (p_user_id, 'Debit Card', 'debit_card', true),
    (p_user_id, 'Credit Card', 'credit_card', true),
    (p_user_id, 'Net Banking', 'net_banking', true),
    (p_user_id, 'Wallet', 'wallet', true)
  on conflict do nothing;
end;
$$;

revoke all on function public.seed_finance_defaults(uuid) from public, anon, authenticated;

create or replace function public.bootstrap_user(p_user_id uuid, p_full_name text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name)
  values (p_user_id, nullif(left(coalesce(p_full_name, ''), 120), ''))
  on conflict (id) do nothing;

  insert into public.app_settings (user_id)
  values (p_user_id)
  on conflict (user_id) do nothing;

  if not exists (select 1 from public.expense_categories where user_id = p_user_id) then
    perform public.seed_finance_defaults(p_user_id);
  end if;
end;
$$;

revoke all on function public.bootstrap_user(uuid, text) from public, anon, authenticated;

-- Backfill defaults for accounts created before this migration.
select public.bootstrap_user(id, null) from auth.users;

-- -----------------------------------------------------------------------------
-- Realtime: live dashboard updates across devices
-- -----------------------------------------------------------------------------

alter publication supabase_realtime add table public.transactions, public.income, public.savings_goals;
