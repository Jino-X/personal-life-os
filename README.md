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
| 2 | Finance & transaction management | ✅ |
| 3 | Bill OCR & AI extraction | ✅ |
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

## Modules

### Finance (`/finance`) & Savings Goals (`/savings`)

- Income and expenses with create/edit/delete, categories (custom, color + icon, archive), payment methods,
  tags and notes. Dialogs are app-wide (`useQuickActions`) so the dashboard, voice assistant and manifest
  shortcuts (`/finance?action=add-expense`) reuse them.
- Unified transaction history (`ledger` view) with search, type/category/payment-method filters, period
  presets or a custom date range, and paginated loading.
- Reports from SQL functions (`finance_totals`, `finance_monthly`, `finance_category_breakdown`,
  `budget_status`, `savings_trend`): monthly income vs expenses, category breakdown, spending vs the previous
  period, budget utilization, savings trend and income sources (Recharts, theme-aware colors).
- Budgets per category or overall, monthly or yearly, with alert thresholds.
- Savings goals with deposits/withdrawals; a trigger keeps `current_amount` in sync and auto-completes goals.
- CSV export (formula-injection safe) and PDF statements (jsPDF, loaded on demand).
- Currency defaults to INR (₹, Indian digit grouping) and is configurable per profile.
- Offline: new expenses/income go to the IndexedDB outbox and sync later; Realtime refreshes other devices.

### Bills & AI extraction (`/bills`)

Upload a PDF invoice, a JPG/PNG/WebP image, or take a photo with the phone camera. The whole pipeline runs
on the device:

1. File validation: type, a 10 MB limit, and magic-byte sniffing (the bucket enforces the same limits).
2. Text extraction: the pdf.js text layer for digital PDFs. Scanned PDFs and photos are rendered/normalised on
   a canvas and read with **Tesseract.js**.
3. **WebLLM** (WebGPU, in a Web Worker) returns schema-constrained JSON: merchant, bill number, bill and due
   dates, total, subtotal, GST/tax, currency, category, bill type, payment status and description.
4. The JSON is normalised and validated with **Zod**, then merged with a rule-based parser tuned for
   Indian bills (`lib/bills/heuristic-parser.ts`). Disagreements and low-confidence fields are highlighted.
5. The editable review form shows the original file and the OCR text. Uncertain extractions require an
   explicit "I've checked" confirmation, and nothing is saved before the user confirms.
6. Duplicate detection (`find_bill_duplicates`: same bill number + merchant, or same merchant + date +
   amount) warns before saving.
7. On save, the original goes to the private `bills` Storage bucket (`<user_id>/<bill_id>/…`), the bill and
   extraction metadata are stored, and the expense can be recorded in Finance. A failed step rolls back
   the upload.
8. Unpaid bills with a due date keep reminder settings (offsets, time, recurrence), which phase 4 schedules.

Without WebGPU, or when on-device AI is switched off, pattern matching and manual entry still work. The AI
model (default Qwen2.5-1.5B, about 1.6 GB) downloads only after the user opts in and is cached by the
browser afterwards.

### Dashboard (`/overview`)

Monthly income, expenses, remaining balance, total savings, savings rate, a 6-month income/expense
comparison, the category breakdown, recent transactions, budgets and quick actions. All figures are queried
from Supabase; nothing is hard-coded.

## Security notes

- Every table has RLS enabled, with policies restricting rows to `auth.uid()`.
- Cross-table references use composite `(user_id, id)` foreign keys, so a row can never point at another
  user's category, payment method or goal (FK checks bypass RLS, so this matters).
- Reporting functions are `SECURITY INVOKER` and filter on `auth.uid()`; the `ledger` view uses
  `security_invoker = true`.
- Security headers (HSTS, frame denial, nosniff, referrer policy, permissions policy) are set in
  `next.config.ts`.
- Post-login redirects only accept same-origin relative paths.
