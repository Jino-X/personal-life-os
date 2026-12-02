"use client";

import { mutate } from "swr";
import { getSupabase } from "@/lib/supabase/client";
import { keyMatches, useData } from "@/hooks/use-data";
import {
  listAnnotations,
  listCollections,
  listFolders,
  listMaterials,
  listRecentMaterials,
  listTags,
  searchMaterials,
  type MaterialFilters,
} from "@/services/library";

export const LIBRARY_KEY = "library";

export function refreshLibrary() {
  return mutate(keyMatches(LIBRARY_KEY));
}

export function useMaterials(filters: MaterialFilters, search: string) {
  const q = search.trim();
  return useData([LIBRARY_KEY, "materials", JSON.stringify(filters), q], async () => {
    if (!q) return { items: await listMaterials(getSupabase(), filters), hits: null };
    const hits = await searchMaterials(getSupabase(), q);
    const items = await listMaterials(getSupabase(), filters, hits.map((h) => h.id));
    const order = new Map(hits.map((h, i) => [h.id, i]));
    items.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
    return { items, hits: new Map(hits.map((h) => [h.id, h.headline])) };
  });
}

export function useLibraryFolders() {
  return useData([LIBRARY_KEY, "folders"], () => listFolders(getSupabase()));
}

export function useCollections() {
  return useData([LIBRARY_KEY, "collections"], () => listCollections(getSupabase()));
}

export function useTags() {
  return useData([LIBRARY_KEY, "tags"], () => listTags(getSupabase()));
}

export function useAnnotations(materialId: string | null) {
  return useData(materialId ? [LIBRARY_KEY, "annotations", materialId] : null, () => listAnnotations(getSupabase(), materialId!));
}

export function useRecentMaterials(limit = 5) {
  return useData([LIBRARY_KEY, "recent", limit], () => listRecentMaterials(getSupabase(), limit));
}
