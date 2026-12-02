"use client";

import { useEffect } from "react";
import { useSettings } from "@/hooks/use-profile";
import { useVaultStore } from "@/stores/vault-store";

/**
 * Locks the vault after N minutes without interaction (Settings → vault
 * auto-lock). 0 means "lock only on reload or sign-out".
 */
export function VaultAutoLock() {
  const { settings } = useSettings();
  const minutes = settings?.vault_auto_lock_minutes ?? 5;
  const unlocked = useVaultStore((s) => s.key !== null);

  useEffect(() => {
    if (!unlocked) return;
    const { touch } = useVaultStore.getState();
    const events = ["pointerdown", "keydown", "scroll", "touchstart"] as const;
    let last = 0;
    const onActivity = () => {
      const now = Date.now();
      if (now - last > 5000) {
        last = now;
        touch();
      }
    };
    for (const e of events) window.addEventListener(e, onActivity, { passive: true });

    const timer = window.setInterval(() => {
      const state = useVaultStore.getState();
      if (minutes > 0 && state.key && Date.now() - state.lastActivity > minutes * 60_000) state.lock();
    }, 15_000);

    return () => {
      for (const e of events) window.removeEventListener(e, onActivity);
      window.clearInterval(timer);
    };
  }, [unlocked, minutes]);

  return null;
}
