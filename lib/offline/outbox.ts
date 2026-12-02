"use client";

import { getSupabase } from "@/lib/supabase/client";
import { outboxAdd, outboxAll, outboxRemove, outboxUpdate, type OutboxTable } from "@/lib/idb";
import { toErrorMessage } from "@/lib/errors";

const SYNC_TAG = "plos-outbox";
const MAX_ATTEMPTS = 8;

type SyncCapableRegistration = ServiceWorkerRegistration & {
  sync?: { register: (tag: string) => Promise<void> };
};

/** Queues an insert to replay later. Payload must include a client-generated `id`. */
export async function enqueueInsert(table: OutboxTable, payload: Record<string, unknown> & { id: string }) {
  await outboxAdd({ id: `${table}:${payload.id}`, table, payload });
  window.dispatchEvent(new CustomEvent("plos:outbox-changed"));
  try {
    const registration = (await navigator.serviceWorker?.ready) as SyncCapableRegistration | undefined;
    await registration?.sync?.register(SYNC_TAG);
  } catch {
    // Background Sync unsupported (Safari/Firefox): we flush on `online` instead.
  }
}

let flushing: Promise<number> | null = null;

/**
 * Replays queued inserts. Upserts on the client-generated primary key so a
 * replay after a partial failure can never create duplicates.
 * Returns the number of entries synced.
 */
export function flushOutbox(): Promise<number> {
  flushing ??= (async () => {
    let synced = 0;
    try {
      const supabase = getSupabase();
      const { data } = await supabase.auth.getSession();
      if (!data.session) return 0;
      for (const entry of await outboxAll()) {
        const { error } = await supabase
          .from(entry.table)
          .upsert(entry.payload as never, { onConflict: "id", ignoreDuplicates: true });
        if (!error) {
          await outboxRemove(entry.id);
          synced += 1;
          continue;
        }
        const attempts = entry.attempts + 1;
        if (attempts >= MAX_ATTEMPTS) {
          await outboxUpdate({ ...entry, attempts, lastError: `${toErrorMessage(error)} (gave up)` });
        } else {
          await outboxUpdate({ ...entry, attempts, lastError: toErrorMessage(error) });
        }
      }
    } finally {
      flushing = null;
      window.dispatchEvent(new CustomEvent("plos:outbox-changed"));
    }
    return synced;
  })();
  return flushing;
}

export async function pendingOutboxCount(): Promise<number> {
  return (await outboxAll()).filter((e) => e.attempts < MAX_ATTEMPTS).length;
}

export function isOfflineError(error: unknown): boolean {
  if (typeof navigator !== "undefined" && !navigator.onLine) return true;
  const message = (error as { message?: string })?.message ?? "";
  return message.includes("Failed to fetch") || message.includes("NetworkError") || message.includes("Load failed");
}
