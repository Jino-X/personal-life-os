"use client";

import { useEffect } from "react";
import { mutate } from "swr";
import { getSupabase } from "@/lib/supabase/client";
import { keyMatches } from "@/hooks/use-data";
import { useUserId } from "@/components/providers/auth-provider";

/** table → SWR key segment to revalidate when that table changes on any device. */
const WATCHED: Record<string, string> = {
  transactions: "finance",
  income: "finance",
  savings_goals: "savings",
  debts: "debts",
  debt_entries: "debts",
  bills: "bills",
  bill_reminders: "bills",
  notifications: "notifications",
  study_materials: "library",
};

/**
 * Supabase Realtime subscription for the signed-in user's rows. Changes made
 * on another device (or by the offline outbox) refresh affected screens.
 */
export function RealtimeSync() {
  const userId = useUserId();

  useEffect(() => {
    if (!userId) return;
    const supabase = getSupabase();
    const pending = new Set<string>();
    let timer: ReturnType<typeof setTimeout> | undefined;

    const flush = () => {
      for (const segment of pending) void mutate(keyMatches(segment));
      pending.clear();
    };

    let channel = supabase.channel(`user-${userId}`);
    for (const [table, segment] of Object.entries(WATCHED)) {
      channel = channel.on(
        "postgres_changes",
        { event: "*", schema: "public", table, filter: `user_id=eq.${userId}` },
        () => {
          pending.add(segment);
          clearTimeout(timer);
          timer = setTimeout(flush, 400);
        },
      );
    }
    channel.subscribe();

    return () => {
      clearTimeout(timer);
      void supabase.removeChannel(channel);
    };
  }, [userId]);

  return null;
}
