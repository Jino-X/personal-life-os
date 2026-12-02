import type { TypedSupabaseClient } from "@/lib/supabase/client";
import { functionsUrl } from "@/lib/env";
import type { ContentLanguage, NewsArticleRow, NewsCategory, NewsFeed, NewsFetchRunRow, SavedNewsRow } from "@/types/database";

type Client = TypedSupabaseClient;

export type NewsQuery = {
  feed: NewsFeed;
  language: ContentLanguage;
  category?: NewsCategory | "all";
  topic?: string | null;
  sort?: "latest" | "trending";
  search?: string;
  limit?: number;
};

const COLUMNS =
  "id, feed, category, language, url, url_hash, title, title_hash, description, image_url, source_name, source_url, ai_topics, trend_score, published_at, fetched_at";

export async function listNews(supabase: Client, q: NewsQuery): Promise<NewsArticleRow[]> {
  let query = supabase.from("news_articles").select(COLUMNS).eq("feed", q.feed).eq("language", q.language);
  if (q.category && q.category !== "all") query = query.eq("category", q.category);
  if (q.topic) query = query.contains("ai_topics", [q.topic]);
  const term = q.search?.trim().replace(/[%_,()*\\:."']/g, " ").trim();
  if (term) query = query.or(`title.ilike.%${term}%,description.ilike.%${term}%`);
  if (q.sort === "trending") {
    query = query.gte("fetched_at", new Date(Date.now() - 3 * 86_400_000).toISOString()).order("trend_score", { ascending: false });
  }
  query = query.order("published_at", { ascending: false, nullsFirst: false }).limit(q.limit ?? 60);
  const { data, error } = await query;
  if (error) throw error;
  return data as NewsArticleRow[];
}

export async function lastNewsRun(supabase: Client, feed: NewsFeed, language: ContentLanguage): Promise<NewsFetchRunRow | null> {
  const { data, error } = await supabase
    .from("news_fetch_runs")
    .select("*")
    .eq("feed", feed)
    .eq("language", language)
    .in("status", ["ok", "partial"])
    .order("started_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data;
}

/** Asks the fetch-news Edge Function to refresh one feed (rate-limited server-side). */
export async function refreshNews(supabase: Client, feed: NewsFeed, language: ContentLanguage) {
  const { data } = await supabase.auth.getSession();
  const response = await fetch(functionsUrl("fetch-news"), {
    method: "POST",
    headers: { Authorization: `Bearer ${data.session?.access_token ?? ""}`, "Content-Type": "application/json" },
    body: JSON.stringify({ feed, language }),
  });
  const body = (await response.json().catch(() => ({}))) as { results?: Array<{ inserted?: number; skipped?: string }>; error?: string };
  if (!response.ok) throw new Error(body.error ?? `Refresh failed (${response.status})`);
  return body.results?.[0] ?? {};
}

export async function listSavedNews(supabase: Client, feed?: NewsFeed): Promise<SavedNewsRow[]> {
  let query = supabase.from("saved_news").select("*").order("created_at", { ascending: false }).limit(200);
  if (feed) query = query.eq("feed", feed);
  const { data, error } = await query;
  if (error) throw error;
  return data;
}

export async function saveArticle(supabase: Client, userId: string, a: NewsArticleRow) {
  const { error } = await supabase.from("saved_news").upsert(
    {
      user_id: userId,
      article_id: a.id,
      url: a.url,
      title: a.title,
      description: a.description,
      image_url: a.image_url,
      source_name: a.source_name,
      feed: a.feed,
      category: a.category,
      language: a.language,
      published_at: a.published_at,
    },
    { onConflict: "user_id,url", ignoreDuplicates: true },
  );
  if (error) throw error;
}

export async function unsaveArticle(supabase: Client, url: string) {
  const { error } = await supabase.from("saved_news").delete().eq("url", url);
  if (error) throw error;
}
