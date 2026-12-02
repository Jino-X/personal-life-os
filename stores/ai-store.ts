"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { checkWebGpu, DEFAULT_MODEL, isKnownModel, loadEngine, loadedModel, unloadEngine, type AiModelId } from "@/lib/ai/webllm";

export type AiStatus = "idle" | "checking" | "unsupported" | "loading" | "ready" | "error";

type AiState = {
  /** User opted in to downloading and running the on-device model. */
  enabled: boolean;
  modelId: AiModelId;
  status: AiStatus;
  progress: number;
  progressText: string;
  error: string | null;
  unsupportedReason: string | null;
  setEnabled: (enabled: boolean) => void;
  setModel: (modelId: string) => void;
  detect: () => Promise<boolean>;
  /** Loads the selected model (downloads once, then served from browser cache). */
  ensureLoaded: () => Promise<boolean>;
  unload: () => Promise<void>;
};

export const useAiStore = create<AiState>()(
  persist(
    (set, get) => ({
      enabled: false,
      modelId: DEFAULT_MODEL,
      status: "idle",
      progress: 0,
      progressText: "",
      error: null,
      unsupportedReason: null,

      setEnabled: (enabled) => {
        set({ enabled });
        if (!enabled) void get().unload();
      },

      setModel: (modelId) => {
        if (!isKnownModel(modelId) || modelId === get().modelId) return;
        set({ modelId, status: loadedModel() === modelId ? "ready" : "idle" });
      },

      detect: async () => {
        if (get().status === "unsupported") return false;
        set({ status: get().status === "idle" ? "checking" : get().status });
        const support = await checkWebGpu();
        if (!support.supported) {
          set({ status: "unsupported", unsupportedReason: support.reason ?? "WebGPU unavailable" });
          return false;
        }
        if (get().status === "checking") set({ status: loadedModel() === get().modelId ? "ready" : "idle" });
        return true;
      },

      ensureLoaded: async () => {
        const { modelId } = get();
        if (loadedModel() === modelId) {
          set({ status: "ready" });
          return true;
        }
        if (!(await get().detect())) return false;
        set({ status: "loading", progress: 0, progressText: "Preparing on-device AI…", error: null });
        try {
          await loadEngine(modelId, (report) =>
            set({ progress: report.progress, progressText: report.text.replace(/\[.*?\]\s*/, "") }),
          );
          set({ status: "ready", progress: 1, progressText: "Ready" });
          return true;
        } catch (error) {
          set({ status: "error", error: (error as Error).message || "Model failed to load" });
          return false;
        }
      },

      unload: async () => {
        await unloadEngine();
        set({ status: "idle", progress: 0, progressText: "" });
      },
    }),
    {
      name: "plos-ai",
      partialize: (s) => ({ enabled: s.enabled, modelId: s.modelId }),
    },
  ),
);
