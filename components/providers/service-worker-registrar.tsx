"use client";

import { useEffect } from "react";
import { usePwaStore, type BeforeInstallPromptEvent } from "@/stores/pwa-store";

/**
 * Registers /sw.js once per page load, captures the install prompt and
 * forwards background-sync wakeups to the outbox flusher.
 *
 * If OneSignal already registered /sw.js?appId=… for the same scope we keep
 * that registration (same file, push handlers enabled) to avoid flapping.
 */
export function ServiceWorkerRegistrar() {
  const setInstallEvent = usePwaStore((s) => s.setInstallEvent);
  const setInstalled = usePwaStore((s) => s.setInstalled);
  const setUpdateReady = usePwaStore((s) => s.setUpdateReady);

  useEffect(() => {
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;
    setInstalled(standalone);

    const onPrompt = (event: Event) => {
      event.preventDefault();
      setInstallEvent(event as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setInstallEvent(null);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);

    if (!("serviceWorker" in navigator) || process.env.NODE_ENV !== "production") {
      return () => {
        window.removeEventListener("beforeinstallprompt", onPrompt);
        window.removeEventListener("appinstalled", onInstalled);
      };
    }

    const onMessage = (event: MessageEvent) => {
      if (event.data?.type === "FLUSH_OUTBOX") {
        window.dispatchEvent(new CustomEvent("plos:flush-outbox"));
      }
    };
    navigator.serviceWorker.addEventListener("message", onMessage);

    (async () => {
      try {
        const existing = await navigator.serviceWorker.getRegistration("/");
        const scriptUrl = existing?.active?.scriptURL ?? existing?.installing?.scriptURL ?? "";
        const registration =
          existing && new URL(scriptUrl || location.href).pathname === "/sw.js"
            ? existing
            : await navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });

        registration.addEventListener("updatefound", () => {
          const worker = registration.installing;
          worker?.addEventListener("statechange", () => {
            if (worker.state === "installed" && navigator.serviceWorker.controller) setUpdateReady(true);
          });
        });
        await registration.update().catch(() => undefined);
      } catch (error) {
        console.warn("Service worker registration failed", error);
      }
    })();

    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
      navigator.serviceWorker.removeEventListener("message", onMessage);
    };
  }, [setInstallEvent, setInstalled, setUpdateReady]);

  return null;
}
