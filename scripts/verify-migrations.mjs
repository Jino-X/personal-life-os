#!/usr/bin/env node
/**
 * Applies every SQL migration in supabase/migrations to an in-memory
 * Postgres (PGlite) so syntax, constraints, RLS policies and functions are
 * checked without Docker or a hosted project.
 *
 * Supabase-only objects (auth schema, storage schema, roles, pg_cron, pg_net,
 * supabase_realtime publication, vault) are replaced with minimal stubs.
 * After the migrations run, a small smoke test exercises RLS isolation.
 *
 * Usage: npm run db:verify
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite-pgvector";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const migrationsDir = join(root, "supabase", "migrations");

const STUBS = /* sql */ `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  create schema if not exists extensions;
  create schema if not exists auth;
  create schema if not exists storage;
  create schema if not exists cron;
  create schema if not exists net;
  create schema if not exists vault;

  create table auth.users (
    id uuid primary key,
    email text,
    raw_user_meta_data jsonb default '{}'::jsonb,
    created_at timestamptz default now()
  );

  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
  $$;
  create function auth.role() returns text language sql stable as $$
    select coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), 'anon')
  $$;
  create function auth.jwt() returns jsonb language sql stable as $$
    select jsonb_build_object('sub', auth.uid(), 'role', auth.role())
  $$;

  create table storage.buckets (
    id text primary key,
    name text not null,
    public boolean default false,
    file_size_limit bigint,
    allowed_mime_types text[]
  );
  create table storage.objects (
    id uuid primary key default gen_random_uuid(),
    bucket_id text references storage.buckets (id),
    name text,
    owner uuid,
    metadata jsonb,
    created_at timestamptz default now()
  );
  alter table storage.objects enable row level security;
  create function storage.foldername(name text) returns text[] language sql immutable as $$
    select (string_to_array(name, '/'))[1:greatest(array_length(string_to_array(name, '/'), 1) - 1, 0)]
  $$;

  create function cron.schedule(job_name text, schedule text, command text) returns bigint
    language sql as $$ select 1::bigint $$;
  create function cron.unschedule(job_name text) returns boolean language sql as $$ select true $$;
  create table cron.job (jobid bigint, jobname text);
  create function net.http_post(url text, headers jsonb default '{}'::jsonb, body jsonb default '{}'::jsonb, timeout_milliseconds integer default 5000)
    returns bigint language sql as $$ select 1::bigint $$;
  create view vault.decrypted_secrets as select ''::text as name, ''::text as decrypted_secret where false;

  create publication supabase_realtime;

  -- Supabase grants API roles access to new objects by default; RLS and
  -- explicit REVOKEs in migrations then narrow it down.
  grant usage on schema public, storage, extensions, auth to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
  alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
  grant all on all tables in schema storage to authenticated, service_role;
  grant execute on all functions in schema auth to authenticated, anon;
`;

/** Strip statements PGlite cannot run but that are valid on Supabase. */
function adapt(sql) {
  return sql
    .replace(/create extension if not exists pg_cron[^;]*;/gi, "")
    .replace(/create extension if not exists pg_net[^;]*;/gi, "")
    .replace(/create extension if not exists pgcrypto[^;]*;/gi, "")
    .replace(/create extension if not exists vector with schema extensions;/gi, "create extension if not exists vector schema extensions;");
}

async function main() {
  const db = new PGlite({ extensions: { vector } });
  await db.exec(STUBS);

  const files = readdirSync(migrationsDir).filter((f) => f.endsWith(".sql")).sort();
  for (const file of files) {
    const sql = adapt(readFileSync(join(migrationsDir, file), "utf8"));
    try {
      await db.exec(sql);
      console.log(`✓ ${file}`);
    } catch (error) {
      console.error(`✗ ${file}\n  ${error.message}`);
      if (error.position) {
        const pos = Number(error.position);
        console.error(`  near: ${sql.slice(Math.max(0, pos - 160), pos + 80).replace(/\n/g, "\n  ")}`);
      }
      process.exit(1);
    }
  }

  await smokeTest(db);
  console.log("\nAll migrations applied and RLS smoke test passed.");
}

async function asUser(db, userId, fn) {
  await db.exec("begin");
  await db.exec(`set local role authenticated`);
  await db.exec(`select set_config('request.jwt.claim.sub', '${userId}', true)`);
  await db.exec(`select set_config('request.jwt.claim.role', 'authenticated', true)`);
  try {
    return await fn();
  } finally {
    await db.exec("rollback");
  }
}

async function smokeTest(db) {
  const alice = "00000000-0000-4000-8000-00000000000a";
  const bob = "00000000-0000-4000-8000-00000000000b";

  await db.exec(`insert into auth.users (id, email, raw_user_meta_data) values
    ('${alice}', 'alice@example.com', '{"full_name":"Alice"}'),
    ('${bob}', 'bob@example.com', '{"full_name":"Bob"}')`);

  const profiles = await db.query("select count(*)::int as n from public.profiles");
  if (profiles.rows[0].n !== 2) throw new Error("bootstrap trigger did not create profiles");

  const settings = await db.query("select count(*)::int as n from public.app_settings");
  if (settings.rows[0].n !== 2) throw new Error("bootstrap trigger did not create app_settings");

  const visible = await asUser(db, alice, () =>
    db.query("select id from public.profiles"),
  );
  if (visible.rows.length !== 1 || visible.rows[0].id !== alice) {
    throw new Error("RLS leak: alice can see other profiles");
  }

  const tables = await db.query(`
    select c.relname as name, c.relrowsecurity as rls
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r'
    order by 1`);
  const missing = tables.rows.filter((t) => !t.rls).map((t) => t.name);
  if (missing.length) throw new Error(`RLS disabled on: ${missing.join(", ")}`);
  console.log(`✓ RLS enabled on ${tables.rows.length} public tables`);

  const extra = await import("./verify-migrations.checks.mjs").catch(() => null);
  if (extra?.default) await extra.default({ db, asUser, alice, bob });
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
