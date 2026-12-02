"use client";

import { useState, useSyncExternalStore } from "react";
import { Download, Share, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { usePwaStore } from "@/stores/pwa-store";
import { useUiStore } from "@/stores/ui-store";

const WEEK = 7 * 24 * 60 * 60 * 1000;

function subscribeNoop() {
  return () => undefined;
}

function useIsIos(): boolean {
  return useSyncExternalStore(
    subscribeNoop,
    () => /iphone|ipad|ipod/i.test(navigator.userAgent) && !/crios|fxios/i.test(navigator.userAgent),
    () => false,
  );
}

/**
 * Install banner. Chromium/Android use the deferred beforeinstallprompt
 * event; iOS Safari has no such event, so we show Add-to-Home-Screen steps.
 */
export function InstallPrompt() {
  const installEvent = usePwaStore((s) => s.installEvent);
  const installed = usePwaStore((s) => s.installed);
  const setInstallEvent = usePwaStore((s) => s.setInstallEvent);
  const dismissedAt = useUiStore((s) => s.installPromptDismissedAt);
  const dismiss = useUiStore((s) => s.dismissInstallPrompt);
  const isIos = useIsIos();
  const [now] = useState(() => Date.now());

  const recentlyDismissed = dismissedAt !== null && now - dismissedAt < WEEK;
  if (installed || recentlyDismissed || (!installEvent && !isIos)) return null;

  const install = async () => {
    if (!installEvent) return;
    await installEvent.prompt();
    const choice = await installEvent.userChoice;
    if (choice.outcome === "accepted") setInstallEvent(null);
    else dismiss();
  };

  return (
    <div
      role="region"
      aria-label="Install app"
      className="mb-4 flex animate-fade-in items-center gap-3 rounded-xl border border-primary/25 bg-accent/60 p-3 text-sm"
    >
      <Download className="size-5 shrink-0 text-primary" aria-hidden />
      <p className="flex-1 text-accent-foreground">
        {isIos && !installEvent ? (
          <>
            Install Life OS: tap <Share className="inline size-4 align-text-bottom" aria-label="Share" /> then{" "}
            <strong>Add to Home Screen</strong>.
          </>
        ) : (
          <>Install Life OS for quick access, offline mode and reminders.</>
        )}
      </p>
      {installEvent && (
        <Button size="sm" onClick={() => void install()}>
          Install
        </Button>
      )}
      <Button size="icon-sm" variant="ghost" onClick={dismiss} aria-label="Dismiss install prompt">
        <X />
      </Button>
    </div>
  );
}
