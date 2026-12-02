-- =============================================================================
-- Personal Life OS — pgvector readiness for semantic search in the library.
--
-- Embeddings are optional: the app uses full-text search today. When an
-- embedding pipeline is added (e.g. a 384-dim on-device model such as
-- all-MiniLM-L6-v2, or a Supabase Edge Function), fill study_materials.embedding
-- and call match_study_materials(). Create the HNSW index once there is data:
--
--   create index study_materials_embedding_idx on public.study_materials
--     using hnsw (embedding extensions.vector_cosine_ops);
-- =============================================================================

create extension if not exists vector with schema extensions;

alter table public.study_materials add column embedding extensions.vector(384);
alter table public.study_materials add column embedding_model text check (char_length(embedding_model) <= 128);

create or replace function public.match_study_materials(
  p_query_embedding extensions.vector(384),
  p_match_count integer default 10,
  p_min_similarity double precision default 0.5
)
returns table (id uuid, title text, similarity double precision)
language sql
stable
security invoker
set search_path = ''
as $$
  select m.id, m.title, 1 - (m.embedding operator(extensions.<=>) p_query_embedding) as similarity
  from public.study_materials m
  where m.user_id = auth.uid()
    and m.embedding is not null
    and 1 - (m.embedding operator(extensions.<=>) p_query_embedding) >= p_min_similarity
  order by m.embedding operator(extensions.<=>) p_query_embedding
  limit greatest(least(p_match_count, 100), 1);
$$;

grant execute on function public.match_study_materials(extensions.vector, integer, double precision) to authenticated;
