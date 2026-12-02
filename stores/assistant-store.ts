"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { AssistantCard } from "@/features/assistant/engine";

export type AssistantMessage = {
  id: string;
  role: "user" | "assistant";
  text?: string;
  source?: "voice" | "text" | "realtime";
  engine?: "webllm" | "rules" | "none";
  card?: AssistantCard;
  createdAt: number;
};

type AssistantState = {
  open: boolean;
  busy: boolean;
  messages: AssistantMessage[];
  /** Speech recognition language. */
  voiceLang: "en-IN" | "ta-IN" | "en-US";
  setOpen: (open: boolean) => void;
  setBusy: (busy: boolean) => void;
  add: (message: Omit<AssistantMessage, "id" | "createdAt">) => string;
  update: (id: string, patch: Partial<AssistantMessage>) => void;
  updateCard: (id: string, patch: Record<string, unknown>) => void;
  clear: () => void;
  setVoiceLang: (lang: AssistantState["voiceLang"]) => void;
};

/** Conversation lives in memory only (it can contain financial details). */
export const useAssistantStore = create<AssistantState>()(
  persist(
    (set) => ({
      open: false,
      busy: false,
      messages: [],
      voiceLang: "en-IN",
      setOpen: (open) => set({ open }),
      setBusy: (busy) => set({ busy }),
      add: (message) => {
        const id = crypto.randomUUID();
        set((s) => ({ messages: [...s.messages.slice(-49), { ...message, id, createdAt: Date.now() }] }));
        return id;
      },
      update: (id, patch) => set((s) => ({ messages: s.messages.map((m) => (m.id === id ? { ...m, ...patch } : m)) })),
      updateCard: (id, patch) =>
        set((s) => ({
          messages: s.messages.map((m) => (m.id === id && m.card ? { ...m, card: { ...m.card, ...patch } as AssistantCard } : m)),
        })),
      clear: () => set({ messages: [] }),
      setVoiceLang: (voiceLang) => set({ voiceLang }),
    }),
    { name: "plos-assistant", partialize: (s) => ({ voiceLang: s.voiceLang }) },
  ),
);

if (typeof window !== "undefined") {
  window.addEventListener("plos:signed-out", () => useAssistantStore.getState().clear());
}
