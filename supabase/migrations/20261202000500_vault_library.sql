-- =============================================================================
-- Personal Life OS — Phase 5: private vault + knowledge library
--
-- VAULT: content is encrypted in the browser (Web Crypto, AES-256-GCM) before
-- upload. The database only ever stores ciphertext plus the *wrapped* data key
-- and KDF parameters (vault_keys) — never a plaintext key or passphrase.
-- Supabase's at-rest encryption is a separate, additional layer.
--
-- LIBRARY: plaintext study materials with PostgreSQL full-text search and an
-- embedding column ready for pgvector semantic search.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- vault_keys: encryption metadata, stored separately from encrypted content
-- -----------------------------------------------------------------------------

create table public.vault_keys (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique default auth.uid() references auth.users (id) on delete cascade,
  kdf text not null default 'PBKDF2-SHA-256' check (kdf in ('PBKDF2-SHA-256')),
  kdf_iterations integer not null check (kdf_iterations between 310000 and 5000000),
  kdf_salt text not null check (char_length(kdf_salt) between 16 and 64),
  wrapped_dek text not null check (char_length(wrapped_dek) between 40 and 200),
  wrapped_dek_iv text not null check (char_length(wrapped_dek_iv) between 12 and 32),
  recovery_salt text not null check (char_length(recovery_salt) between 16 and 64),
  recovery_wrapped_dek text not null check (char_length(recovery_wrapped_dek) between 40 and 200),
  recovery_wrapped_dek_iv text not null check (char_length(recovery_wrapped_dek_iv) between 12 and 32),
  key_version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger vault_keys_set_updated_at
  before update on public.vault_keys
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- vault_folders (names are plaintext — keep them neutral), vault_items, vault_files
-- -----------------------------------------------------------------------------

create table public.vault_folders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  color text not null default '#94a3b8' check (color ~ '^#[0-9a-fA-F]{6}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id)
);
create unique index vault_folders_user_name_key on public.vault_folders (user_id, lower(name));
create trigger vault_folders_set_updated_at before update on public.vault_folders
  for each row execute function public.set_updated_at();

create table public.vault_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  folder_id uuid,
  item_type text not null check (item_type in ('note', 'image', 'pdf', 'audio', 'video', 'document', 'personal_info', 'link')),
  category text not null default 'general'
    check (category in ('general', 'identity', 'finance', 'health', 'work', 'family', 'travel', 'legal', 'education', 'other')),
  is_favorite boolean not null default false,
  has_file boolean not null default false,
  -- AES-GCM ciphertext (base64) of {title, body, url, tags, fields, …}
  ciphertext text not null check (char_length(ciphertext) between 16 and 2800000),
  iv text not null check (char_length(iv) between 12 and 32),
  key_version integer not null default 1,
  last_opened_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id),
  foreign key (user_id, folder_id) references public.vault_folders (user_id, id) on delete set null (folder_id)
);
create index vault_items_user_created_idx on public.vault_items (user_id, created_at desc);
create index vault_items_user_folder_idx on public.vault_items (user_id, folder_id);
create trigger vault_items_set_updated_at before update on public.vault_items
  for each row execute function public.set_updated_at();

create table public.vault_files (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  item_id uuid not null,
  storage_path text not null unique check (char_length(storage_path) <= 300),
  iv text not null check (char_length(iv) between 12 and 32),
  -- AES-GCM ciphertext of {name, type, size}
  encrypted_meta text not null check (char_length(encrypted_meta) <= 4000),
  meta_iv text not null check (char_length(meta_iv) between 12 and 32),
  size_bytes bigint not null check (size_bytes between 1 and 52428800),
  created_at timestamptz not null default now(),
  foreign key (user_id, item_id) references public.vault_items (user_id, id) on delete cascade
);
create index vault_files_item_idx on public.vault_files (item_id);

-- -----------------------------------------------------------------------------
-- Library
-- -----------------------------------------------------------------------------

create table public.study_folders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  parent_id uuid,
  color text not null default '#60a5fa' check (color ~ '^#[0-9a-fA-F]{6}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id),
  foreign key (user_id, parent_id) references public.study_folders (user_id, id) on delete cascade
);
create trigger study_folders_set_updated_at before update on public.study_folders
  for each row execute function public.set_updated_at();

create table public.study_collections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  description text check (char_length(description) <= 500),
  color text not null default '#a78bfa' check (color ~ '^#[0-9a-fA-F]{6}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id)
);
create unique index study_collections_user_name_key on public.study_collections (user_id, lower(name));
create trigger study_collections_set_updated_at before update on public.study_collections
  for each row execute function public.set_updated_at();

create table public.study_tags (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 40),
  color text not null default '#94a3b8' check (color ~ '^#[0-9a-fA-F]{6}$'),
  created_at timestamptz not null default now(),
  unique (user_id, id)
);
create unique index study_tags_user_name_key on public.study_tags (user_id, lower(name));

create table public.study_materials (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  folder_id uuid,
  collection_id uuid,
  material_type text not null check (material_type in ('note', 'url', 'youtube', 'pdf', 'image', 'audio', 'video')),
  title text not null check (char_length(btrim(title)) between 1 and 300),
  url text check (char_length(url) <= 2048 and (url is null or url ~* '^https?://')),
  youtube_id text check (youtube_id ~ '^[A-Za-z0-9_-]{11}$'),
  content text check (char_length(content) <= 200000),
  notes text check (char_length(notes) <= 50000),
  file_path text check (char_length(file_path) <= 512),
  file_mime text check (char_length(file_mime) <= 100),
  file_size bigint check (file_size between 0 and 52428800),
  reading_status text not null default 'to_read' check (reading_status in ('to_read', 'reading', 'completed', 'archived')),
  progress integer not null default 0 check (progress between 0 and 100),
  is_favorite boolean not null default false,
  ai_summary text check (char_length(ai_summary) <= 5000),
  summary_model text check (char_length(summary_model) <= 128),
  summary_generated_at timestamptz,
  last_opened_at timestamptz,
  search_vector tsvector generated always as (
    setweight(to_tsvector('simple', coalesce(title, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(title, '')), 'A') ||
    setweight(to_tsvector('simple', coalesce(ai_summary, '')), 'B') ||
    setweight(to_tsvector('english', coalesce(notes, '')), 'B') ||
    setweight(to_tsvector('simple', coalesce(notes, '')), 'C') ||
    setweight(to_tsvector('english', left(coalesce(content, ''), 100000)), 'C') ||
    setweight(to_tsvector('simple', coalesce(url, '')), 'D')
  ) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id),
  foreign key (user_id, folder_id) references public.study_folders (user_id, id) on delete set null (folder_id),
  foreign key (user_id, collection_id) references public.study_collections (user_id, id) on delete set null (collection_id)
);
create index study_materials_user_created_idx on public.study_materials (user_id, created_at desc);
create index study_materials_search_idx on public.study_materials using gin (search_vector);
create trigger study_materials_set_updated_at before update on public.study_materials
  for each row execute function public.set_updated_at();

create table public.study_material_tags (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  material_id uuid not null,
  tag_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (material_id, tag_id),
  foreign key (user_id, material_id) references public.study_materials (user_id, id) on delete cascade,
  foreign key (user_id, tag_id) references public.study_tags (user_id, id) on delete cascade
);
create index study_material_tags_tag_idx on public.study_material_tags (tag_id);

create table public.study_annotations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  material_id uuid not null,
  quote text check (char_length(quote) <= 5000),
  note text check (char_length(note) <= 5000),
  location text check (char_length(location) <= 80),
  color text not null default '#facc15' check (color ~ '^#[0-9a-fA-F]{6}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint study_annotations_has_text check (coalesce(quote, note) is not null),
  foreign key (user_id, material_id) references public.study_materials (user_id, id) on delete cascade
);
create index study_annotations_material_idx on public.study_annotations (material_id, created_at);
create trigger study_annotations_set_updated_at before update on public.study_annotations
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- RLS for all phase-5 tables
-- -----------------------------------------------------------------------------

do $$
declare
  t text;
begin
  foreach t in array array[
    'vault_keys', 'vault_folders', 'vault_items', 'vault_files',
    'study_folders', 'study_collections', 'study_tags', 'study_materials',
    'study_material_tags', 'study_annotations'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for select to authenticated using ((select auth.uid()) = user_id)', t || '_select_own', t);
    execute format('create policy %I on public.%I for insert to authenticated with check ((select auth.uid()) = user_id)', t || '_insert_own', t);
    execute format('create policy %I on public.%I for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)', t || '_update_own', t);
    execute format('create policy %I on public.%I for delete to authenticated using ((select auth.uid()) = user_id)', t || '_delete_own', t);
  end loop;
end;
$$;

-- -----------------------------------------------------------------------------
-- Full-text search with ranking and highlighted snippets
-- -----------------------------------------------------------------------------

create or replace function public.search_study_materials(p_query text, p_limit integer default 50)
returns table (id uuid, rank real, headline text)
language sql
stable
security invoker
set search_path = ''
as $$
  with q as (
    select websearch_to_tsquery('english', p_query) || websearch_to_tsquery('simple', p_query) as query
  )
  select m.id,
         ts_rank_cd(m.search_vector, q.query) as rank,
         ts_headline(
           'simple',
           coalesce(nullif(m.notes, ''), nullif(m.ai_summary, ''), left(coalesce(m.content, ''), 4000), m.title),
           q.query,
           'MaxFragments=2, MinWords=6, MaxWords=24, StartSel=<<, StopSel=>>'
         )
  from public.study_materials m, q
  where m.user_id = auth.uid()
    and m.search_vector @@ q.query
  order by rank desc, m.updated_at desc
  limit greatest(least(p_limit, 200), 1);
$$;

grant execute on function public.search_study_materials(text, integer) to authenticated;

-- -----------------------------------------------------------------------------
-- Storage: `vault` holds only encrypted blobs; `library` holds study files.
-- -----------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('vault', 'vault', false, 52428800, array['application/octet-stream']),
  ('library', 'library', false, 52428800, array['application/pdf', 'image/*', 'audio/*', 'video/*'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

do $$
declare
  b text;
begin
  foreach b in array array['vault', 'library'] loop
    execute format(
      'create policy %I on storage.objects for select to authenticated using (bucket_id = %L and (storage.foldername(name))[1] = (select auth.uid())::text)',
      b || '_objects_select_own', b);
    execute format(
      'create policy %I on storage.objects for insert to authenticated with check (bucket_id = %L and (storage.foldername(name))[1] = (select auth.uid())::text)',
      b || '_objects_insert_own', b);
    execute format(
      'create policy %I on storage.objects for update to authenticated using (bucket_id = %L and (storage.foldername(name))[1] = (select auth.uid())::text) with check (bucket_id = %L and (storage.foldername(name))[1] = (select auth.uid())::text)',
      b || '_objects_update_own', b, b);
    execute format(
      'create policy %I on storage.objects for delete to authenticated using (bucket_id = %L and (storage.foldername(name))[1] = (select auth.uid())::text)',
      b || '_objects_delete_own', b);
  end loop;
end;
$$;

-- Library changes refresh other open devices (vault tables are deliberately excluded).
alter publication supabase_realtime add table public.study_materials;
