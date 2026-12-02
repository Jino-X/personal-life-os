"use client";

import { mutate } from "swr";
import { getSupabase } from "@/lib/supabase/client";
import { keyMatches, useData } from "@/hooks/use-data";
import { getVaultKeys, listVaultEntries, listVaultFolders } from "@/services/vault";
import { useVaultStore } from "@/stores/vault-store";

export const VAULT_KEY = "vault";

/** Vault queries are never mirrored to IndexedDB (offline: false). */
export function refreshVault() {
  return mutate(keyMatches(VAULT_KEY));
}

export function useVaultKeys() {
  return useData([VAULT_KEY, "keys"], () => getVaultKeys(getSupabase()), { offline: false, revalidateOnFocus: false });
}

export function useVaultFolders() {
  return useData([VAULT_KEY, "folders"], () => listVaultFolders(getSupabase()), { offline: false });
}

export function useVaultEntries() {
  const key = useVaultStore((s) => s.key);
  const userId = useVaultStore((s) => s.userId);
  const unlockedAt = useVaultStore((s) => s.unlockedAt);
  return useData(key && userId ? [VAULT_KEY, "entries", String(unlockedAt)] : null, () =>
    listVaultEntries(getSupabase(), key!, userId!),
    { offline: false, revalidateOnFocus: false },
  );
}
