"use client";

import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { usePwaStore } from "@/stores/pwa-store";

/** Shown when a new service worker is waiting; activates it and reloads. */
export function UpdateBanner() {
  const updateReady = usePwaStore((s) => s.updateReady);
  if (!updateReady) return null;

  const update = async () => {
    const registration = await navigator.serviceWorker.getRegistration();
    navigator.serviceWorker.addEventListener("controllerchange", () => window.location.reload(), { once: true });
    if (registration?.waiting) registration.waiting.postMessage({ type: "SKIP_WAITING" });
    else window.location.reload();
  };

  return (
    <div role="status" className="mb-4 flex items-center gap-3 rounded-xl border border-info/30 bg-info/10 p-3 text-sm">
      <RefreshCw className="size-4 shrink-0 text-info" aria-hidden />
      <p className="flex-1">A new version of Life OS is ready.</p>
      <Button size="sm" onClick={() => void update()}>
        Reload
      </Button>
    </div>
  );
}
