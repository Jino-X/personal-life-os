import { create } from "zustand";

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

type PwaState = {
  installEvent: BeforeInstallPromptEvent | null;
  installed: boolean;
  updateReady: boolean;
  setInstallEvent: (event: BeforeInstallPromptEvent | null) => void;
  setInstalled: (installed: boolean) => void;
  setUpdateReady: (ready: boolean) => void;
};

export const usePwaStore = create<PwaState>((set) => ({
  installEvent: null,
  installed: false,
  updateReady: false,
  setInstallEvent: (installEvent) => set({ installEvent }),
  setInstalled: (installed) => set({ installed }),
  setUpdateReady: (updateReady) => set({ updateReady }),
}));
