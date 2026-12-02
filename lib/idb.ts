"use client";

import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type { Database } from "@/types/database";

/**
 * Device-local persistence (IndexedDB, origin-private):
 *  - outbox:    mutations captured while offline, replayed idempotently.
 *  - cache:     last-known query results so screens render offline.
 *  - summaries: on-device AI summaries (news, library).
 *
 * Vault content is never written here. Everything is cleared on sign-out.
 */

/** Tables whose inserts may be queued offline (client-generated UUID keys). */
export type OutboxTable = Extract<
  keyof Database["public"]["Tables"],
  "transactions" | "income" | "savings_contributions" | "prayer_journal" | "bible_readings"
>;

export type OutboxEntry = {
  id: string;
  table: OutboxTable;
  payload: Record<string, unknown>;
  createdAt: number;
  attempts: number;
  lastError?: string;
};

type CacheEntry = { key: string; value: unknown; updatedAt: number };
type SummaryEntry = { key: string; summary: string; model: string; createdAt: number };

interface LifeOsDB extends DBSchema {
  outbox: { key: string; value: OutboxEntry; indexes: { createdAt: number } };
  cache: { key: string; value: CacheEntry };
  summaries: { key: string; value: SummaryEntry };
}

let dbPromise: Promise<IDBPDatabase<LifeOsDB>> | null = null;

function db(): Promise<IDBPDatabase<LifeOsDB>> {
  if (typeof indexedDB === "undefined") return Promise.reject(new Error("IndexedDB unavailable"));
  dbPromise ??= openDB<LifeOsDB>("personal-life-os", 1, {
    upgrade(database) {
      const outbox = database.createObjectStore("outbox", { keyPath: "id" });
      outbox.createIndex("createdAt", "createdAt");
      database.createObjectStore("cache", { keyPath: "key" });
      database.createObjectStore("summaries", { keyPath: "key" });
    },
  });
  return dbPromise;
}

export async function cacheGet<T>(key: string): Promise<T | undefined> {
  try {
    return (await (await db()).get("cache", key))?.value as T | undefined;
  } catch {
    return undefined;
  }
}

export async function cacheSet(key: string, value: unknown): Promise<void> {
  try {
    await (await db()).put("cache", { key, value, updatedAt: Date.now() });
  } catch {
    // Storage may be full or blocked (private mode); caching is best-effort.
  }
}

export async function summaryGet(key: string): Promise<SummaryEntry | undefined> {
  try {
    return await (await db()).get("summaries", key);
  } catch {
    return undefined;
  }
}

export async function summarySet(key: string, summary: string, model: string): Promise<void> {
  try {
    await (await db()).put("summaries", { key, summary, model, createdAt: Date.now() });
  } catch {
    /* best-effort */
  }
}

export async function outboxAdd(entry: Omit<OutboxEntry, "createdAt" | "attempts">): Promise<void> {
  await (await db()).put("outbox", { ...entry, createdAt: Date.now(), attempts: 0 });
}

export async function outboxAll(): Promise<OutboxEntry[]> {
  try {
    return await (await db()).getAllFromIndex("outbox", "createdAt");
  } catch {
    return [];
  }
}

export async function outboxRemove(id: string): Promise<void> {
  await (await db()).delete("outbox", id);
}

export async function outboxUpdate(entry: OutboxEntry): Promise<void> {
  await (await db()).put("outbox", entry);
}

export async function clearLocalData(): Promise<void> {
  try {
    const database = await db();
    await Promise.all([database.clear("outbox"), database.clear("cache"), database.clear("summaries")]);
  } catch {
    /* ignore */
  }
}
