"use client";

import { useEffect } from "react";
import { useUserId } from "@/components/providers/auth-provider";
import { useSettings } from "@/hooks/use-profile";
import { isPushConfigured, linkUser, unlinkUser } from "@/lib/push/onesignal";

/**
 * When push is enabled for the account, initialises OneSignal on load and
 * links this browser to the user's external id so Edge Functions can target it.
 */
export function PushProvider() {
  const userId = useUserId();
  const { settings } = useSettings();
  const enabled = Boolean(settings?.push_enabled);

  useEffect(() => {
    if (!userId || !enabled || !isPushConfigured()) return;
    void linkUser(userId).catch((error) => console.warn("Push init failed", error));
  }, [userId, enabled]);

  useEffect(() => {
    const onSignOut = () => void unlinkUser();
    window.addEventListener("plos:signed-out", onSignOut);
    return () => window.removeEventListener("plos:signed-out", onSignOut);
  }, []);

  return null;
}
