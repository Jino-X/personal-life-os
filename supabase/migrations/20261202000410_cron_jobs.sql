-- =============================================================================
-- Personal Life OS — Supabase Cron schedules
--
-- pg_cron calls Edge Functions through pg_net. The project URL and the shared
-- cron secret are read from Supabase Vault at run time, so no secret is stored
-- in this migration. Create them once (SQL editor):
--
--   select vault.create_secret('https://<project-ref>.supabase.co', 'project_url');
--   select vault.create_secret('<long-random-string>', 'cron_secret');
--
-- and set the same value as the CRON_SECRET Edge Function secret.
-- =============================================================================

create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

create or replace function public.invoke_edge_function(p_name text, p_body jsonb default '{}'::jsonb)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_secret text;
begin
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'project_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'cron_secret';
  if v_url is null or v_secret is null then
    raise notice 'invoke_edge_function: project_url/cron_secret missing from Vault; skipping %', p_name;
    return null;
  end if;
  return net.http_post(
    url := rtrim(v_url, '/') || '/functions/v1/' || p_name,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secret),
    body := p_body,
    timeout_milliseconds := 55000
  );
end;
$$;

revoke all on function public.invoke_edge_function(text, jsonb) from public, anon, authenticated;

-- Re-runnable: drop existing jobs with the same names first.
select cron.unschedule(jobname) from cron.job where jobname in ('dispatch-reminders');

-- Every 5 minutes: deliver due bill reminders, custom reminders and Bible reminders.
select cron.schedule('dispatch-reminders', '*/5 * * * *', $$ select public.invoke_edge_function('dispatch-reminders') $$);
