"use client";

import { create } from "zustand";

/**
 * In-memory vault session. The data key (a non-extractable CryptoKey) lives
 * only here — never in localStorage, IndexedDB or the service worker — so a
 * reload, sign-out or auto-lock always requires the passphrase again.
 */
type VaultSession = {
  key: CryptoKey | null;
  userId: string | null;
  unlockedAt: number | null;
  lastActivity: number;
  unlock: (key: CryptoKey, userId: string) => void;
  lock: () => void;
  touch: () => void;
};

export const useVaultStore = create<VaultSession>((set) => ({
  key: null,
  userId: null,
  unlockedAt: null,
  lastActivity: 0,
  unlock: (key, userId) => set({ key, userId, unlockedAt: Date.now(), lastActivity: Date.now() }),
  lock: () => set({ key: null, userId: null, unlockedAt: null }),
  touch: () => set({ lastActivity: Date.now() }),
}));

if (typeof window !== "undefined") {
  window.addEventListener("plos:signed-out", () => useVaultStore.getState().lock());
}
