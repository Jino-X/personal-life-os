-- =============================================================================
-- Personal Life OS — Phase 7: news, AI news and Bible (English + Tamil)
--
-- news_articles is a shared cache written only by the fetch-news Edge Function
-- (service role) so feeds are fetched once, not per user. Users can read it
-- and keep personal bookmarks in saved_news (snapshot survives cache cleanup).
-- Bible text is fetched from a free-to-use Bible API through the `bible` Edge
-- Function and cached in bible_cache (service role only).
-- =============================================================================

create table public.news_articles (
  id uuid primary key default gen_random_uuid(),
  feed text not null check (feed in ('general', 'ai')),
  category text not null check (category in ('india', 'world', 'technology', 'business', 'science', 'ai')),
  language text not null check (language in ('en', 'ta')),
  url text not null check (char_length(url) <= 2048 and url ~* '^https?://'),
  url_hash text not null unique,
  title text not null check (char_length(title) between 1 and 500),
  title_hash text not null,
  description text check (char_length(description) <= 2000),
  image_url text check (char_length(image_url) <= 2048 and (image_url is null or image_url ~* '^https://')),
  source_name text not null check (char_length(source_name) <= 120),
  source_url text check (char_length(source_url) <= 500),
  ai_topics text[] not null default '{}',
  trend_score integer not null default 0,
  published_at timestamptz,
  fetched_at timestamptz not null default now(),
  search_vector tsvector generated always as (
    setweight(to_tsvector('simple', coalesce(title, '')), 'A') ||
    setweight(to_tsvector('simple', coalesce(description, '')), 'B')
  ) stored
);

create unique index news_articles_dedupe_key on public.news_articles (language, feed, title_hash);
create index news_articles_list_idx on public.news_articles (feed, language, category, published_at desc);
create index news_articles_trend_idx on public.news_articles (feed, language, trend_score desc, published_at desc);
create index news_articles_topics_idx on public.news_articles using gin (ai_topics);
create index news_articles_search_idx on public.news_articles using gin (search_vector);

alter table public.news_articles enable row level security;
create policy "news_articles_read" on public.news_articles for select to authenticated using (true);
revoke insert, update, delete on public.news_articles from anon, authenticated;

create table public.saved_news (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  article_id uuid references public.news_articles (id) on delete set null,
  url text not null check (char_length(url) <= 2048 and url ~* '^https?://'),
  title text not null check (char_length(title) <= 500),
  description text check (char_length(description) <= 2000),
  image_url text check (char_length(image_url) <= 2048),
  source_name text check (char_length(source_name) <= 120),
  feed text check (feed in ('general', 'ai')),
  category text,
  language text check (language in ('en', 'ta')),
  published_at timestamptz,
  note text check (char_length(note) <= 1000),
  created_at timestamptz not null default now(),
  unique (user_id, url)
);
create index saved_news_user_idx on public.saved_news (user_id, created_at desc);

alter table public.saved_news enable row level security;
create policy "saved_news_select_own" on public.saved_news for select to authenticated using ((select auth.uid()) = user_id);
create policy "saved_news_insert_own" on public.saved_news for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "saved_news_update_own" on public.saved_news for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "saved_news_delete_own" on public.saved_news for delete to authenticated using ((select auth.uid()) = user_id);

create table public.news_fetch_runs (
  id uuid primary key default gen_random_uuid(),
  feed text not null check (feed in ('general', 'ai')),
  language text not null check (language in ('en', 'ta')),
  status text not null default 'running' check (status in ('running', 'ok', 'partial', 'failed')),
  inserted integer not null default 0,
  sources_ok integer not null default 0,
  sources_failed integer not null default 0,
  error text check (char_length(error) <= 1000),
  started_at timestamptz not null default now(),
  finished_at timestamptz
);
create index news_fetch_runs_recent_idx on public.news_fetch_runs (feed, language, started_at desc);

alter table public.news_fetch_runs enable row level security;
create policy "news_fetch_runs_read" on public.news_fetch_runs for select to authenticated using (true);

-- Keep the shared cache small; bookmarks keep their own snapshot.
create or replace function public.prune_news(p_keep_days integer default 14)
returns integer
language sql
security definer
set search_path = ''
as $$
  with deleted as (
    delete from public.news_articles
    where coalesce(published_at, fetched_at) < now() - make_interval(days => greatest(p_keep_days, 3))
    returning 1
  )
  select count(*)::integer from deleted;
$$;
revoke all on function public.prune_news(integer) from public, anon, authenticated;
grant execute on function public.prune_news(integer) to service_role;

-- -----------------------------------------------------------------------------
-- Bible
-- -----------------------------------------------------------------------------

create table public.bible_cache (
  cache_key text primary key check (char_length(cache_key) <= 200),
  payload jsonb not null,
  fetched_at timestamptz not null default now()
);
alter table public.bible_cache enable row level security; -- no policies: service role only
revoke all on public.bible_cache from anon, authenticated;

create table public.bible_readings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  translation_id text not null check (char_length(translation_id) <= 64),
  book_id text not null check (book_id ~ '^[1-3A-Z]{3}$'),
  chapter integer not null check (chapter between 1 and 150),
  plan_id text check (char_length(plan_id) <= 64),
  plan_day integer check (plan_day between 1 and 400),
  read_on date not null default current_date,
  created_at timestamptz not null default now(),
  unique (user_id, book_id, chapter, read_on)
);
create index bible_readings_user_date_idx on public.bible_readings (user_id, read_on desc);
create index bible_readings_plan_idx on public.bible_readings (user_id, plan_id, plan_day);

create table public.bible_favorites (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  translation_id text not null check (char_length(translation_id) <= 64),
  language text not null default 'en' check (language in ('en', 'ta')),
  book_id text not null check (book_id ~ '^[1-3A-Z]{3}$'),
  chapter integer not null check (chapter between 1 and 150),
  verse_start integer not null check (verse_start between 1 and 176),
  verse_end integer check (verse_end between 1 and 176),
  reference text not null check (char_length(reference) <= 120),
  text_snapshot text not null check (char_length(text_snapshot) <= 4000),
  note text check (char_length(note) <= 2000),
  color text not null default '#facc15' check (color ~ '^#[0-9a-fA-F]{6}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, translation_id, book_id, chapter, verse_start)
);
create trigger bible_favorites_set_updated_at before update on public.bible_favorites
  for each row execute function public.set_updated_at();

create table public.bible_notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  book_id text not null check (book_id ~ '^[1-3A-Z]{3}$'),
  chapter integer not null check (chapter between 1 and 150),
  verse integer check (verse between 1 and 176),
  translation_id text check (char_length(translation_id) <= 64),
  title text check (char_length(title) <= 200),
  body text not null check (char_length(body) between 1 and 20000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index bible_notes_user_idx on public.bible_notes (user_id, book_id, chapter);
create trigger bible_notes_set_updated_at before update on public.bible_notes
  for each row execute function public.set_updated_at();

create table public.prayer_journal (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 200),
  body text check (char_length(body) <= 20000),
  category text not null default 'request'
    check (category in ('request', 'thanksgiving', 'praise', 'confession', 'intercession', 'guidance', 'other')),
  status text not null default 'open' check (status in ('open', 'answered', 'archived')),
  scripture_ref text check (char_length(scripture_ref) <= 120),
  answered_on date,
  answer_note text check (char_length(answer_note) <= 5000),
  prayed_count integer not null default 0 check (prayed_count >= 0),
  last_prayed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint prayer_answered_has_date check (status <> 'answered' or answered_on is not null)
);
create index prayer_journal_user_idx on public.prayer_journal (user_id, status, created_at desc);
create trigger prayer_journal_set_updated_at before update on public.prayer_journal
  for each row execute function public.set_updated_at();

do $$
declare
  t text;
begin
  foreach t in array array['bible_readings', 'bible_favorites', 'bible_notes', 'prayer_journal'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for select to authenticated using ((select auth.uid()) = user_id)', t || '_select_own', t);
    execute format('create policy %I on public.%I for insert to authenticated with check ((select auth.uid()) = user_id)', t || '_insert_own', t);
    execute format('create policy %I on public.%I for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)', t || '_update_own', t);
    execute format('create policy %I on public.%I for delete to authenticated using ((select auth.uid()) = user_id)', t || '_delete_own', t);
  end loop;
end;
$$;

-- Reading streaks (gaps-and-islands over distinct reading days).
create or replace function public.bible_streak(p_today date default current_date)
returns table (current_streak integer, longest_streak integer, total_days integer, read_today boolean)
language sql
stable
security invoker
set search_path = ''
as $$
  with days as (
    select distinct read_on from public.bible_readings where user_id = auth.uid() and read_on <= p_today
  ),
  islands as (
    select read_on, read_on - (row_number() over (order by read_on))::integer as grp from days
  ),
  runs as (
    select min(read_on) as start_day, max(read_on) as end_day, count(*)::integer as length from islands group by grp
  )
  select
    coalesce((select length from runs where end_day >= p_today - 1 order by end_day desc limit 1), 0),
    coalesce((select max(length) from runs), 0),
    (select count(*)::integer from days),
    exists (select 1 from days where read_on = p_today);
$$;
grant execute on function public.bible_streak(date) to authenticated;

-- -----------------------------------------------------------------------------
-- Cron: refresh news every 2 hours, prune daily.
-- -----------------------------------------------------------------------------

select cron.unschedule(jobname) from cron.job where jobname in ('fetch-news', 'prune-news');
select cron.schedule('fetch-news', '15 */2 * * *', $$ select public.invoke_edge_function('fetch-news', '{"feed":"all","language":"all"}'::jsonb) $$);
select cron.schedule('prune-news', '30 3 * * *', $$ select public.prune_news(14) $$);
