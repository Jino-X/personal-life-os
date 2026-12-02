"use client";

import { mutate } from "swr";
import { getSupabase } from "@/lib/supabase/client";
import { keyMatches, useData } from "@/hooks/use-data";
import { lastNewsRun, listNews, listSavedNews, type NewsQuery } from "@/services/news";
import type { ContentLanguage, NewsFeed } from "@/types/database";

export const NEWS_KEY = "news";

export function refreshNewsCache() {
  return mutate(keyMatches(NEWS_KEY));
}

export function useNews(query: NewsQuery) {
  return useData([NEWS_KEY, "list", JSON.stringify(query)], () => listNews(getSupabase(), query), { refreshInterval: 15 * 60_000 });
}

export function useLastRun(feed: NewsFeed, language: ContentLanguage) {
  return useData([NEWS_KEY, "run", feed, language], () => lastNewsRun(getSupabase(), feed, language));
}

export function useSavedNews(feed?: NewsFeed) {
  return useData([NEWS_KEY, "saved", feed ?? "all"], () => listSavedNews(getSupabase(), feed));
}
