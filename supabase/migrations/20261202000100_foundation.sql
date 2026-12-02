-- =============================================================================
-- Personal Life OS — Phase 1: foundation
-- profiles, app_settings, shared helpers, new-user bootstrap.
-- Every user-owned table uses UUID keys, timestamps and Row Level Security.
-- =============================================================================

create extension if not exists pgcrypto with schema extensions;

-- -----------------------------------------------------------------------------
-- Shared helpers
-- -----------------------------------------------------------------------------

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

comment on function public.set_updated_at() is
  'Trigger helper that keeps updated_at current on every UPDATE.';

-- -----------------------------------------------------------------------------
-- profiles: one row per auth user
-- -----------------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text check (char_length(full_name) <= 120),
  avatar_url text check (char_length(avatar_url) <= 2048),
  currency text not null default 'INR' check (currency ~ '^[A-Z]{3}$'),
  locale text not null default 'en-IN' check (char_length(locale) between 2 and 16),
  timezone text not null default 'Asia/Kolkata' check (char_length(timezone) between 1 and 64),
  onboarded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

alter table public.profiles enable row level security;

create policy "profiles_select_own" on public.profiles
  for select to authenticated using ((select auth.uid()) = id);
create policy "profiles_insert_own" on public.profiles
  for insert to authenticated with check ((select auth.uid()) = id);
create policy "profiles_update_own" on public.profiles
  for update to authenticated using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

-- -----------------------------------------------------------------------------
-- app_settings: per-user preferences (theme, language, reminders, vault lock)
-- -----------------------------------------------------------------------------

create table public.app_settings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users (id) on delete cascade,
  theme text not null default 'dark' check (theme in ('dark', 'light', 'system')),
  content_language text not null default 'en' check (content_language in ('en', 'ta')),
  news_categories text[] not null default array['india', 'world', 'technology', 'business', 'science'],
  bible_translation_en text not null default 'BSB' check (char_length(bible_translation_en) <= 64),
  bible_translation_ta text check (char_length(bible_translation_ta) <= 64),
  bible_plan_id text check (char_length(bible_plan_id) <= 64),
  bible_plan_started_on date,
  bible_reminder_enabled boolean not null default false,
  bible_reminder_time time not null default '06:30',
  bill_reminder_time time not null default '09:00',
  push_enabled boolean not null default false,
  vault_auto_lock_minutes integer not null default 5 check (vault_auto_lock_minutes between 0 and 240),
  assistant_voice_enabled boolean not null default true,
  assistant_model text check (char_length(assistant_model) <= 128),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger app_settings_set_updated_at
  before update on public.app_settings
  for each row execute function public.set_updated_at();

alter table public.app_settings enable row level security;

create policy "app_settings_select_own" on public.app_settings
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "app_settings_insert_own" on public.app_settings
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "app_settings_update_own" on public.app_settings
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- -----------------------------------------------------------------------------
-- New-user bootstrap: create the profile and settings rows on sign-up.
-- Later phases replace public.bootstrap_user() to seed more defaults.
-- -----------------------------------------------------------------------------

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
end;
$$;

revoke all on function public.bootstrap_user(uuid, text) from public, anon, authenticated;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.bootstrap_user(new.id, new.raw_user_meta_data ->> 'full_name');
  return new;
end;
$$;

revoke all on function public.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Lets a signed-in user repair missing bootstrap rows (e.g. users created
-- before this migration ran). Only ever touches the caller's own rows.
create or replace function public.ensure_user_bootstrap()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  perform public.bootstrap_user(v_uid, null);
end;
$$;

revoke all on function public.ensure_user_bootstrap() from public, anon;
grant execute on function public.ensure_user_bootstrap() to authenticated;
