"use client";

import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { publicEnv } from "@/lib/env";
import type { Database } from "@/types/database";

export type TypedSupabaseClient = SupabaseClient<Database>;

let client: TypedSupabaseClient | null = null;

/**
 * Browser Supabase client (singleton). Sessions live in cookies so the
 * proxy can refresh them; every query is constrained by Row Level Security.
 */
export function getSupabase(): TypedSupabaseClient {
  if (!client) {
    client = createBrowserClient<Database>(publicEnv.supabaseUrl, publicEnv.supabaseKey);
  }
  return client;
}

/** Returns the signed-in user's id or throws — used by service functions. */
export async function requireUserId(supabase: TypedSupabaseClient = getSupabase()): Promise<string> {
  const { data, error } = await supabase.auth.getSession();
  const id = data.session?.user.id;
  if (error || !id) throw new Error("You are signed out. Please sign in again.");
  return id;
}
