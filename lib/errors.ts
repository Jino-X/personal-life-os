import type { PostgrestError } from "@supabase/supabase-js";

/** Turns Supabase/Postgres/network errors into short, user-facing text. */
export function toErrorMessage(error: unknown, fallback = "Something went wrong. Please try again."): string {
  if (!error) return fallback;
  if (typeof error === "string") return error;
  const e = error as Partial<PostgrestError> & { message?: string; status?: number };
  if (e.code === "23505") return "That item already exists.";
  if (e.code === "23503") return "This item is linked to something that no longer exists.";
  if (e.code === "23514") return "Some values are outside the allowed range.";
  if (e.code === "42501" || e.status === 401 || e.status === 403) return "You don't have access to do that.";
  if (e.message?.includes("Failed to fetch") || e.message?.includes("NetworkError")) {
    return "You appear to be offline. Check your connection and try again.";
  }
  if (e.message?.includes("JWT")) return "Your session expired. Please sign in again.";
  return e.message || fallback;
}

/** Unwraps a Supabase `{ data, error }` result, throwing on error. */
export function unwrap<T>(result: { data: T | null; error: unknown }): T {
  if (result.error) throw result.error;
  return result.data as T;
}
