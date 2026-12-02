/**
 * fetch-news — refreshes the shared news cache (English + Tamil, general + AI).
 *
 * Triggered every 2 hours by Supabase Cron (x-cron-secret) and on demand by a
 * signed-in user ("Refresh"), which is rate-limited to once per 10 minutes
 * per feed/language. Articles are de-duplicated by normalised URL and title,
 * tagged with AI topics, and AI stories get a cross-source trend score.
 */
import { adminClient, isCronRequest, requireUser } from "../_shared/auth.ts";
import { handle, HttpError, json } from "../_shared/http.ts";
import { AI_TOPIC_RULES, FEEDS, type FeedConfig } from "../_shared/news-feeds.ts";
import { parseFeed, type FeedItem } from "../_shared/rss.ts";
import type { SupabaseClient } from "../_shared/deps.ts";

type Feed = "general" | "ai";
type Lang = "en" | "ta";

const USER_AGENT = "PersonalLifeOS/1.0 (personal news reader)";
const MANUAL_COOLDOWN_MS = 10 * 60 * 1000;

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("").slice(0, 40);
}

function normaliseUrl(raw: string): string | null {
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    url.hash = "";
    for (const key of [...url.searchParams.keys()]) {
      if (/^(utm_|at_|fbclid|gclid|ref$|ocid|cmpid|xtor)/i.test(key)) url.searchParams.delete(key);
    }
    return url.toString();
  } catch {
    return null;
  }
}

function normaliseTitle(title: string): string {
  return title.toLowerCase().normalize("NFKC").replace(/[^\p{L}\p{N}]+/gu, " ").trim().slice(0, 120);
}

/** Google News titles look like "Headline - Publisher". */
function splitGoogleTitle(item: FeedItem): { title: string; source: string | null } {
  const idx = item.title.lastIndexOf(" - ");
  if (item.url.includes("news.google.com") && idx > 20) {
    return { title: item.title.slice(0, idx).trim(), source: item.sourceName ?? item.title.slice(idx + 3).trim() };
  }
  return { title: item.title, source: item.sourceName };
}

function aiTopics(text: string): string[] {
  return AI_TOPIC_RULES.filter(([, re]) => re.test(text)).map(([topic]) => topic);
}

async function fetchFeed(config: FeedConfig): Promise<FeedItem[]> {
  const response = await fetch(config.url, {
    headers: { "User-Agent": USER_AGENT, Accept: "application/rss+xml, application/atom+xml, application/xml, text/xml" },
    signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
  const xml = await response.text();
  return parseFeed(xml).slice(0, config.limit ?? 20);
}

type Row = {
  feed: Feed;
  category: FeedConfig["category"];
  language: Lang;
  url: string;
  url_hash: string;
  title: string;
  title_hash: string;
  description: string | null;
  image_url: string | null;
  source_name: string;
  source_url: string | null;
  ai_topics: string[];
  published_at: string | null;
};

async function toRows(config: FeedConfig, items: FeedItem[]): Promise<Row[]> {
  const rows: Row[] = [];
  for (const item of items) {
    const url = normaliseUrl(item.url);
    if (!url || !item.title) continue;
    const { title, source } = splitGoogleTitle(item);
    const description = item.description && normaliseTitle(item.description).startsWith(normaliseTitle(title).slice(0, 40)) ? null : item.description;
    const published = item.publishedAt ? new Date(item.publishedAt) : null;
    rows.push({
      feed: config.feed,
      category: config.category,
      language: config.language,
      url,
      url_hash: await sha256(url),
      title: title.slice(0, 500),
      title_hash: await sha256(`${config.language}:${normaliseTitle(title)}`),
      description: description ? description.slice(0, 600) : null,
      image_url: item.imageUrl?.startsWith("https://") ? item.imageUrl.slice(0, 2048) : null,
      source_name: (config.source ?? source ?? new URL(url).hostname.replace(/^www\./, "")).slice(0, 120),
      source_url: item.sourceUrl,
      ai_topics: config.feed === "ai" ? aiTopics(`${title} ${description ?? ""}`) : [],
      published_at: published && !Number.isNaN(published.getTime()) && published.getTime() < Date.now() + 3_600_000 ? published.toISOString() : null,
    });
  }
  return rows;
}

async function insertNew(db: SupabaseClient, rows: Row[]): Promise<number> {
  if (!rows.length) return 0;
  // De-duplicate within the batch, then against what's already stored.
  const seen = new Set<string>();
  const unique = rows.filter((r) => {
    const key = `${r.feed}:${r.title_hash}`;
    if (seen.has(r.url_hash) || seen.has(key)) return false;
    seen.add(r.url_hash);
    seen.add(key);
    return true;
  });
  const existing = new Set<string>();
  for (let i = 0; i < unique.length; i += 150) {
    const chunk = unique.slice(i, i + 150);
    const [{ data: byUrl }, { data: byTitle }] = await Promise.all([
      db.from("news_articles").select("url_hash").in("url_hash", chunk.map((r) => r.url_hash)),
      db.from("news_articles").select("title_hash, feed").in("title_hash", chunk.map((r) => r.title_hash)),
    ]);
    for (const r of byUrl ?? []) existing.add(r.url_hash);
    for (const r of byTitle ?? []) existing.add(`${r.feed}:${r.title_hash}`);
  }
  const fresh = unique.filter((r) => !existing.has(r.url_hash) && !existing.has(`${r.feed}:${r.title_hash}`));
  let inserted = 0;
  for (let i = 0; i < fresh.length; i += 100) {
    const { data, error } = await db
      .from("news_articles")
      .upsert(fresh.slice(i, i + 100), { onConflict: "url_hash", ignoreDuplicates: true })
      .select("id");
    if (error) console.error("insert failed", error.message);
    inserted += data?.length ?? 0;
  }
  return inserted;
}

const STOP = new Set(["with", "from", "that", "this", "will", "have", "about", "into", "their", "after", "over", "more", "says", "said", "news", "what", "your", "they", "when", "than", "been", "just", "make", "makes", "using", "uses", "how", "the", "and", "for"]);

/** Cross-source clustering: stories covered by several outlets trend higher. */
async function scoreTrends(db: SupabaseClient, language: Lang) {
  const since = new Date(Date.now() - 48 * 3_600_000).toISOString();
  const { data } = await db
    .from("news_articles")
    .select("id, title, source_name, ai_topics, trend_score")
    .eq("feed", "ai")
    .eq("language", language)
    .gte("fetched_at", since)
    .limit(400);
  const items = (data ?? []).map((a) => ({
    ...a,
    tokens: new Set(normaliseTitle(a.title).split(" ").filter((w: string) => w.length >= 4 && !STOP.has(w))),
  }));
  const updates: Array<{ id: string; score: number }> = [];
  for (const a of items) {
    let score = 0;
    for (const b of items) {
      if (a.id === b.id || a.source_name === b.source_name) continue;
      let shared = 0;
      for (const t of a.tokens) if (b.tokens.has(t)) shared += 1;
      if (shared >= 2) score += 1;
    }
    score = score * 10 + (a.ai_topics as string[]).filter((t) => ["openai", "google", "anthropic", "meta", "microsoft"].includes(t)).length * 2;
    if (score !== a.trend_score) updates.push({ id: a.id, score });
  }
  for (let i = 0; i < updates.length; i += 25) {
    await Promise.all(updates.slice(i, i + 25).map((u) => db.from("news_articles").update({ trend_score: u.score }).eq("id", u.id)));
  }
}

async function refresh(db: SupabaseClient, feed: Feed, language: Lang) {
  const { data: run } = await db.from("news_fetch_runs").insert({ feed, language }).select("id").single();
  const configs = FEEDS.filter((f) => f.feed === feed && f.language === language);
  const results = await Promise.allSettled(configs.map(async (c) => toRows(c, await fetchFeed(c))));
  const rows = results.flatMap((r) => (r.status === "fulfilled" ? r.value : []));
  const failed = results.filter((r) => r.status === "rejected") as PromiseRejectedResult[];
  const inserted = await insertNew(db, rows);
  if (feed === "ai") await scoreTrends(db, language);
  await db
    .from("news_fetch_runs")
    .update({
      status: failed.length === 0 ? "ok" : failed.length === configs.length ? "failed" : "partial",
      inserted,
      sources_ok: configs.length - failed.length,
      sources_failed: failed.length,
      error: failed.map((f) => String(f.reason)).join("; ").slice(0, 1000) || null,
      finished_at: new Date().toISOString(),
    })
    .eq("id", run?.id);
  return { feed, language, inserted, sources: configs.length, failed: failed.length };
}

Deno.serve(
  handle(async (req) => {
    const cron = isCronRequest(req);
    if (!cron) await requireUser(req);
    const body = (await req.json().catch(() => ({}))) as { feed?: string; language?: string };
    const feeds: Feed[] = body.feed === "general" ? ["general"] : body.feed === "ai" ? ["ai"] : ["general", "ai"];
    const languages: Lang[] = body.language === "en" ? ["en"] : body.language === "ta" ? ["ta"] : ["en", "ta"];
    if (!cron && feeds.length * languages.length > 2) throw new HttpError(400, "Refresh one feed at a time.");

    const db = adminClient();
    const results = [];
    for (const feed of feeds) {
      for (const language of languages) {
        if (!cron) {
          const { data: last } = await db
            .from("news_fetch_runs")
            .select("started_at, status")
            .eq("feed", feed)
            .eq("language", language)
            .order("started_at", { ascending: false })
            .limit(1)
            .maybeSingle();
          if (last && Date.now() - new Date(last.started_at).getTime() < MANUAL_COOLDOWN_MS && last.status !== "failed") {
            results.push({ feed, language, skipped: "recently refreshed" });
            continue;
          }
        }
        results.push(await refresh(db, feed, language));
      }
    }
    return json({ ok: true, results });
  }),
);
