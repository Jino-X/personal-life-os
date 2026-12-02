"use client";

import useSWR, { type SWRConfiguration, type SWRResponse } from "swr";
import { cacheGet, cacheSet } from "@/lib/idb";
import { useUserId } from "@/components/providers/auth-provider";

/**
 * SWR wrapper for user-scoped Supabase reads.
 *  - Keys are namespaced by user id so accounts never share cache entries.
 *  - Successful results are mirrored to IndexedDB; when the network is
 *    unavailable the last-known result is returned instead of an error.
 *  - Pass `null` as the key to skip fetching.
 */
export function useData<T>(
  key: readonly unknown[] | null,
  fetcher: () => Promise<T>,
  options: SWRConfiguration<T> & { offline?: boolean } = {},
): SWRResponse<T> {
  const userId = useUserId();
  const { offline = true, ...swrOptions } = options;
  const fullKey = key && userId ? [userId, ...key] : null;
  const storageKey = fullKey ? JSON.stringify(fullKey) : "";

  return useSWR<T>(
    fullKey,
    async () => {
      try {
        const data = await fetcher();
        if (offline) void cacheSet(storageKey, data);
        return data;
      } catch (error) {
        if (offline) {
          const cached = await cacheGet<T>(storageKey);
          if (cached !== undefined && typeof navigator !== "undefined" && !navigator.onLine) return cached;
        }
        throw error;
      }
    },
    swrOptions,
  );
}

/** Revalidates every cached query whose key contains `segment` (e.g. "transactions"). */
export function keyMatches(segment: string) {
  return (key: unknown) => Array.isArray(key) && key.includes(segment);
}
