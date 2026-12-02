"use client";

import { useCallback } from "react";
import { mutate } from "swr";
import { getSupabase } from "@/lib/supabase/client";
import { keyMatches, useData } from "@/hooks/use-data";
import { useSettings } from "@/hooks/use-profile";
import { getChapter, getStreak, listFavorites, listNotes, listPrayers, listReadings, listTranslations } from "@/services/bible";
import type { ContentLanguage } from "@/types/database";

export const BIBLE_KEY = "bible";
export const DEFAULT_TRANSLATION: Record<ContentLanguage, string> = { en: "BSB", ta: "tam_irv" };

export function refreshBible() {
  return mutate(keyMatches(BIBLE_KEY));
}

export function useTranslations() {
  return useData([BIBLE_KEY, "translations"], () => listTranslations(getSupabase()), { revalidateOnFocus: false });
}

/** Translation for a language: the saved preference if available, else the first match. */
export function useBibleTranslation(lang: ContentLanguage): [string, (id: string) => void] {
  const { settings, save } = useSettings();
  const translations = useTranslations();
  const preferred = (lang === "ta" ? settings?.bible_translation_ta : settings?.bible_translation_en) ?? DEFAULT_TRANSLATION[lang];
  const available = translations.data?.filter((t) => t.language === lang) ?? [];
  const id = !translations.data || available.some((t) => t.id === preferred) ? preferred : (available[0]?.id ?? preferred);
  const setId = useCallback(
    (next: string) => void save(lang === "ta" ? { bible_translation_ta: next } : { bible_translation_en: next }),
    [lang, save],
  );
  return [id, setId];
}

export function useChapter(translation: string | null, book: string, chapter: number) {
  return useData(translation ? [BIBLE_KEY, "chapter", translation, book, chapter] : null, () =>
    getChapter(getSupabase(), translation!, book, chapter),
    { revalidateOnFocus: false, dedupingInterval: 60 * 60_000 },
  );
}

export function useReadings(planId?: string | null) {
  return useData([BIBLE_KEY, "readings", planId ?? "all"], () => listReadings(getSupabase(), { planId: planId ?? undefined, limit: planId ? 2000 : 60 }));
}

export function useStreak(today: string) {
  return useData([BIBLE_KEY, "streak", today], () => getStreak(getSupabase(), today));
}

export function useFavorites() {
  return useData([BIBLE_KEY, "favorites"], () => listFavorites(getSupabase()));
}

export function useBibleNotes() {
  return useData([BIBLE_KEY, "notes"], () => listNotes(getSupabase()));
}

export function usePrayers() {
  return useData([BIBLE_KEY, "prayers"], () => listPrayers(getSupabase()));
}
