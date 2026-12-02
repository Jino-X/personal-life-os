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
| 4 | Notifications & reminders | ✅ |
| 5 | Private vault & knowledge library | ✅ |
| 6 | WebLLM & voice assistant | ✅ |
| 7 | Trending news, AI news & Bible (English + Tamil) | ✅ |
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

## Edge Functions & Cron

```bash
supabase secrets set --env-file supabase/functions/.env   # APP_URL, CRON_SECRET, ONESIGNAL_*, LIVEKIT_*
supabase functions deploy                                  # deploys every function in supabase/functions
npm run functions:check                                    # deno check (requires Deno 2)
```

Then store the project URL and the same cron secret in Vault (SQL editor) so `pg_cron` can call the functions:

```sql
select vault.create_secret('https://<project-ref>.supabase.co', 'project_url');
select vault.create_secret('<same value as CRON_SECRET>', 'cron_secret');
```

| Function | Trigger | Auth |
| -------- | ------- | ---- |
| `dispatch-reminders` | Cron, every 5 min | `x-cron-secret` header (gateway JWT check off) |
| `push-test` | Settings → Send test | User JWT, 1 per minute |
| `livekit-token` | Assistant → Realtime voice | User JWT |
| `fetch-news` | Cron every 2 h + Refresh button | `x-cron-secret` or user JWT (10-minute cooldown) |
| `bible` | Bible pages | User JWT |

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

### Reminders & notifications (`/bills?tab=reminders`, bell icon)

- **Bill reminders** for electricity, internet, phone, rent, credit cards, subscriptions, insurance, loans,
  water, gas and custom bills. A bill with a due date gets reminders on the due date and/or 1, 3, 5 or 7
  days before (or any custom number of days), at a chosen time in the user's time zone. The
  `schedule_bill_reminders` trigger keeps `bill_reminders` in sync when the due date, schedule or status
  changes.
- **Custom schedules**: extra date/time reminders per bill, plus standalone one-time or recurring
  (daily/weekly/monthly/yearly) reminders. Snooze, mark done and cancel are supported.
- **Mark paid** (`mark_bill_paid` RPC): sets the payment date, optionally records the expense, cancels
  pending reminders and creates the next bill of a recurring series exactly once (`series_parent_id`).
- **Dispatch**: Supabase Cron runs `dispatch-reminders` every 5 minutes through `pg_net`. It claims due
  reminders with `FOR UPDATE SKIP LOCKED`, writes a `notifications` row keyed by `(user_id, dedupe_key)`
  **before** sending (so a reminder can never be delivered twice), sends Web Push through OneSignal's
  REST API with the notification id as idempotency key, and stores the outcome. Daily Bible reminders are
  sent in the user's chosen language (English or Tamil).
- **Notification center**: the unread badge, history, mark read/delete, and a live toast via Realtime.
- **Settings → Notifications**: enable push on this device (OneSignal Web SDK, logged in with the Supabase
  user id as `external_id`), default reminder time, daily Bible reminder, and a test notification
  (`push-test` function). iOS users are guided to install the PWA first.

The OneSignal REST API key, the service-role key and the cron secret exist only as Edge Function secrets
(`supabase/functions/.env.example`). Only the public OneSignal App ID is used in the browser.

### Private Vault (`/vault`): client-side encryption

The vault uses the **Web Crypto API** in the browser (`lib/crypto/vault-crypto.ts`):

| Piece | Algorithm |
| ----- | --------- |
| Data key (DEK) | Random AES-256-GCM key, generated on the device |
| Passphrase → key-encryption key | PBKDF2-SHA-256, 600,000 iterations, 16-byte random salt |
| Recovery key → key-encryption key | 160-bit random key (shown once as `XXXX-…`), HKDF-SHA-256 |
| Wrapping | AES-GCM `wrapKey` of the DEK under each key-encryption key |
| Items and files | AES-256-GCM with a fresh 96-bit IV per message and AAD binding each ciphertext to its owner and row id |

- `vault_keys` (separate from content) stores only KDF parameters, salts, IVs and the **wrapped** DEK. The
  passphrase, recovery key and unwrapped DEK never leave the browser. The session key is
  non-extractable and lives only in memory (`stores/vault-store.ts`), so it is gone after a reload,
  sign-out or auto-lock (configurable: 1–60 minutes idle, or on reload only).
- Titles, notes, tags, URLs, personal-info fields, file names and file contents are encrypted. Item
  type, category, folder names, favorites and timestamps are not, because they drive organisation.
- Files are encrypted before upload to the private `vault` bucket, which only accepts
  `application/octet-stream`. They are downloaded through 60-second signed URLs and decrypted locally
  for preview (image, PDF, audio, video) or download.
- Supported: secure notes, personal info (with hidden fields and copy), website links, images, PDFs,
  audio, video and other documents. Also folders, categories, tags, local search, favorites, recently
  added, edit and delete.
- **Recovery**: the recovery key can set a new passphrase without re-encrypting data. The passphrase can be
  changed and the recovery key rotated in Vault security. **If both the passphrase and the recovery key
  are lost, the data cannot be recovered by anyone.**
- Supabase's own database and storage encryption at rest is a separate server-side layer and is **not**
  end-to-end encryption. The vault's protection comes from the client-side encryption above. Vault
  queries are never written to IndexedDB or the service worker cache.

### Knowledge Library (`/library`)

- Text notes, URLs, YouTube links (privacy-enhanced embeds), PDFs, images, audio and video (private
  `library` bucket, signed URLs).
- Collections, folders, tags, favorites, reading status and progress, personal notes, annotations
  (quote, note, page or timestamp), and AI summaries generated on the device (WebLLM, with an extractive
  fallback when WebGPU is unavailable).
- **PostgreSQL full-text search**: a weighted, generated `tsvector` (English stemming plus a `simple`
  config that works for Tamil text), a GIN index, and `search_study_materials()` returning ranked results with
  highlighted snippets.
- **pgvector ready**: the `embedding vector(384)` column and `match_study_materials()` cosine-similarity
  function are in place (see `supabase/migrations/*_pgvector_ready.sql`). Filling embeddings and adding
  an HNSW index enables semantic search without schema changes.

### AI voice assistant (floating mic on every screen, `/assistant`)

Commands such as *"I spent 450 rupees on groceries today"*, *"Add 5000 rupees as income"*, *"Remind me to pay
my electricity bill on December 10"*, *"How much did I spend this month?"*, *"Show my savings for the last
three months"*, *"Save this link in my study materials"*, *"Create a private note"* and *"Show today's AI news"*.

- **Input**: the Web Speech API (English India/US or Tamil) with interim text, Stop (submit) and Cancel
  (discard), plus microphone permission status. Typing always works as a fallback.
- **Understanding**: a rule-based parser handles confident, common phrasings instantly, offline and
  without a GPU. Other input goes to **WebLLM** (in a Web Worker), which fills a flat JSON schema. A model
  loading indicator shows download progress.
- **Tool architecture** (`lib/assistant/tools.ts`): every action is a named tool with a Zod schema and a
  kind (mutation, query, navigation or chat). Model output that doesn't validate is discarded.
- **Safety**: the recognised text is shown as the user's message. Mutations (add expense/income,
  reminders, save link, private note) appear as a confirmation card with the parsed fields and
  Confirm / Edit / Cancel. Arguments are re-validated immediately before writing. AI output never writes
  to the database on its own.
- **Queries** answer from Supabase (spending by period/category, savings trend chart, bills due).
  Navigation commands open the matching page.
- **Realtime transport (optional)**: when `NEXT_PUBLIC_LIVEKIT_URL` and the `livekit-token` function
  secrets are set, the microphone can stream over **LiveKit** to a private per-user room. Transcriptions
  from a LiveKit Agent (`lk.transcription` text stream) go through the same validated pipeline. Tokens
  are minted server-side (HS256, 10 minutes); the LiveKit secret never reaches the browser.
- Works without WebGPU: pattern matching, manual forms and text input keep every feature usable.

### English & Tamil (தமிழ்)

The Bible, Daily News and AI News sections work in **English and Tamil**. A language switch on each page
(and in Settings → Preferences) sets the content language and translates the section's UI labels. Tamil
text uses Noto Sans Tamil with taller line height (`:lang(ta)`). Daily Bible reminders are also sent in the
chosen language.

### Daily News (`/news`) & AI News (`/ai-news`)

- `fetch-news` (Edge Function, every 2 hours via Supabase Cron, plus a manual **Refresh** limited to once
  per 10 minutes) reads RSS/Atom feeds into a shared `news_articles` cache. Users can read it but only the
  function can write to it.
  - **English**: Google News India topic feeds plus The Hindu and BBC for India, World, Technology,
    Business and Science.
  - **Tamil**: Google News Tamil topic feeds (sources such as Daily Thanthi, Dinamani, Hindu Tamil) and
    BBC Tamil.
  - **AI**: OpenAI, Google DeepMind, Google AI, Microsoft AI, Hugging Face, TechCrunch, The Verge, MIT
    Technology Review, arXiv cs.CL, Google News searches for Anthropic, Meta AI and open-source LLMs, and
    a Tamil AI search.
- Deduplication by normalised URL (tracking parameters stripped) and normalised title. AI stories are
  tagged by topic (OpenAI, Google, Anthropic, Meta, Microsoft, open source, research, releases, launches,
  dev tools) and get a **trend score** from cross-source coverage in the last 48 hours.
- Headlines with source attribution, published time, thumbnail when available, short description and a
  link to the original. Also search, categories (Trending, Latest, Releases, Research, Product launches,
  Developer tools, plus company filters), bookmarks (`saved_news` keeps a snapshot) and on-device AI
  summaries cached in IndexedDB.
- `prune_news()` keeps the cache to 14 days.

### Bible & Journal (`/bible`)

- Text comes through the `bible` Edge Function (a signed-in-only proxy with a 90-day cache in
  `bible_cache`) from the **Free Use Bible API** (bible.helloao.org), which serves public-domain and
  openly licensed translations. That includes 50+ English ones (default **BSB**, Berean Standard Bible,
  public domain) and the Tamil **Indian Revised Version** (`tam_irv`, CC BY-SA) and **Tamil Contemporary**
  (`tam_tcv`). Licence links appear under each chapter. API.Bible can be enabled with `API_BIBLE_KEY` for
  more licensed translations. No copyrighted text is bundled with the app.
- **Today**: verse of the day, a short original devotional (English and Tamil) with a reflection question
  and prayer, today's reading from the active plan, reading streaks (`bible_streak()`) and history.
- **Read**: 66 books with English and Tamil names, chapter navigation, translation picker, **parallel
  English and Tamil view**, and verse actions (save to favorites, add a note, copy).
- **Plans**: Bible in a year (Old Testament plus New Testament & Psalms daily, all 1,189 chapters), New
  Testament in 90 days, Gospels in 30 days, and Psalms & Proverbs in a month, with progress tracking.
- **Saved**: favorite verses (text snapshot, reference, translation) and notes.
- **Prayer journal**: requests, thanksgiving, praise and more; a "prayed" counter, and marking prayers
  answered with a date and note.
- Daily reminders: Settings → Notifications → Daily Bible reminder (delivered by `dispatch-reminders`).

### Dashboard (`/overview`)

Monthly income, expenses, remaining balance, total savings and savings rate. A 6-month income/expense
comparison, category breakdown, recent transactions, budgets, upcoming bills, and today's tasks and
reminders. Recently added vault items and study materials. Today's trending headlines, the latest AI news,
the verse of the day and today's Bible reading plan. Quick actions: add expense or income, upload a bill,
add a reminder, create a secure note, add study material, and start the voice assistant. All figures
are queried from Supabase; nothing is hard-coded.

## Security notes

- Every table has RLS enabled, with policies restricting rows to `auth.uid()`.
- Cross-table references use composite `(user_id, id)` foreign keys, so a row can never point at another
  user's category, payment method or goal (FK checks bypass RLS, so this matters).
- Reporting functions are `SECURITY INVOKER` and filter on `auth.uid()`; the `ledger` view uses
  `security_invoker = true`.
- Security headers (HSTS, frame denial, nosniff, referrer policy, permissions policy) are set in
  `next.config.ts`.
- Post-login redirects only accept same-origin relative paths.
