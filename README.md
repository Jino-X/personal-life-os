# Personal Life OS

A private, AI-powered personal management PWA: finance, bills, savings, an end-to-end encrypted vault, a
knowledge library, daily news (English & Tamil), AI news, a bilingual Bible & prayer journal, and an on-device
voice assistant.

Built with **Next.js (App Router) + React + TypeScript (strict)**, **Tailwind CSS + shadcn/ui (Radix)**, and
**Supabase** (Postgres, Auth, Storage, Realtime, Edge Functions, Cron). There is no separate backend
service: the browser talks to Supabase under Row Level Security, and the few operations that need secrets run
in Supabase Edge Functions.

## Implementation status

| Phase | Scope | Status |
| ----- | ----- | ------ |
| 1 | Foundation, design system, authentication, PWA | ✅ |
| 2 | Finance & transaction management | ⏳ |
| 3 | Bill OCR & AI extraction | ⏳ |
| 4 | Notifications & reminders | ⏳ |
| 5 | Private vault & knowledge library | ⏳ |
| 6 | WebLLM & voice assistant | ⏳ |
| 7 | Trending news, AI news & Bible (English + Tamil) | ⏳ |
| 8 | Production hardening & deployment | ⏳ |

## Architecture

```
app/                 Routes (App Router). (auth) = public auth pages, (app) = signed-in shell
components/ui/       shadcn/ui primitives (Radix)
components/layout/   App shell: sidebar, top nav, bottom nav, voice FAB, install prompt
components/shared/   Design-system building blocks: states, stat cards, fields, dialogs
components/providers Theme, SWR, auth and service-worker providers
features/<module>/   Feature-scoped components (independent modules)
hooks/               Reusable hooks (data, online status, media queries, profile)
lib/                 Supabase clients, env, formatting, IndexedDB, offline outbox
services/            Typed Supabase service functions (one file per domain)
stores/              Zustand stores (UI chrome, PWA state)
schemas/             Zod validation schemas shared by forms and services
types/               Database types (same shape as `supabase gen types`)
workers/             Web workers (OCR / AI)
public/              Service worker, icons
supabase/migrations  SQL migrations: tables, RLS, storage policies, functions, cron
supabase/functions   Deno Edge Functions (secrets live only here)
scripts/             Tooling (migration verifier)
```

**Rendering model.** Next.js 16 runs with Cache Components. Every app page is prerendered as a static
shell (no user data in the HTML); authenticated data is fetched in Client Components with the browser
Supabase client and SWR, so Postgres RLS is the single authorization boundary. `proxy.ts` refreshes the
Supabase session cookie and redirects signed-out visitors to `/login`.

**Offline.** `public/sw.js` caches hashed build assets and app shells only. It never caches Supabase traffic,
signed URLs or vault content. Query results are mirrored to IndexedDB (`lib/idb.ts`) so screens render
offline, and inserts made offline go to an IndexedDB outbox that is replayed idempotently (client-generated
UUIDs + upsert) on reconnect or via Background Sync. All local data is cleared on sign-out.

## Local development

Prerequisites: Node.js 20.9+ and a Supabase project (hosted, or local via the Supabase CLI + Docker).

```bash
npm install
cp .env.example .env.local      # fill in your Supabase URL and publishable key
npm run db:verify               # applies all migrations to in-memory Postgres + RLS smoke test
npm run dev                     # http://localhost:3000
```

Useful scripts:

| Script | Purpose |
| ------ | ------- |
| `npm run check` | lint + typecheck + migration verification + production build |
| `npm run db:verify` | Runs every migration against PGlite with Supabase stubs and checks RLS isolation |
| `npm run db:push` | Pushes migrations to the linked Supabase project (`supabase link` first) |
| `npm run db:types` | Regenerates database types from the linked project |

The service worker registers only in production builds (`npm run build && npm start`).

## Supabase setup

1. Create a project at [supabase.com](https://supabase.com).
2. Apply the migrations, either with `supabase link --project-ref <ref>` and `npm run db:push`, or by
   running each file in `supabase/migrations` in order in the SQL editor.
3. **Authentication → URL configuration**: set the Site URL to your deployed URL and add
   `http://localhost:3000/auth/callback` and `https://<your-domain>/auth/callback` as redirect URLs.
4. **Authentication → Providers → Email**: keep email confirmation on. After you create your account,
   disable sign-ups (this is a single-person app) and set `NEXT_PUBLIC_ALLOW_SIGNUP=false`.
5. Copy the project URL and publishable key into `.env.local`.

## Environment variables

See [`.env.example`](.env.example). Only browser-safe values are `NEXT_PUBLIC_*`: the Supabase URL and
publishable key, the OneSignal App ID and the LiveKit URL. The Supabase service-role key, OneSignal REST
API key, LiveKit API secret and any third-party keys are **Edge Function secrets only**.

## Design system

- Semantic color tokens in `app/globals.css` (`background`, `card`, `primary`, `positive`, `warning`,
  `chart-1…8`) with dark as the default theme and a matching light theme (next-themes).
- Geist for Latin text and Noto Sans Tamil for Tamil (`:lang(ta)` gets the Tamil font and taller lines).
- Shared building blocks: `PageHeader`, `StatCard`, `EmptyState`, `ErrorState`, skeletons, `Field`,
  `ConfirmDialog`.
- Desktop: collapsible sidebar + top navigation. Mobile: bottom navigation, "More" sheet, and a floating
  voice-assistant button.

## PWA

- Manifest (`app/manifest.ts`) with standard + maskable icons and shortcuts.
- Service worker with app-shell caching, an offline fallback page and Background Sync for the outbox.
- Install prompt: native prompt on Android/desktop Chromium; Add-to-Home-Screen instructions on iOS.
- Offline indicator and pending-sync counter in the top bar.

## Security notes

- Every table has RLS enabled, with policies restricting rows to `auth.uid()`.
- Security headers (HSTS, frame denial, nosniff, referrer policy, permissions policy) are set in
  `next.config.ts`.
- Post-login redirects only accept same-origin relative paths.
