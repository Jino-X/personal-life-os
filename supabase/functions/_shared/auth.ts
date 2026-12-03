import { createClient, type SupabaseClient, type User } from "./deps.ts";
import { HttpError } from "./http.ts";
import { requireEnv } from "./env.ts";

/**
 * Server key injected by Supabase: the legacy service_role JWT, or the new
 * `sb_secret_…` key from SUPABASE_SECRET_KEYS (JSON) on newer projects.
 */
function serverKey(): string {
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (legacy) return legacy;
  const secrets = Deno.env.get("SUPABASE_SECRET_KEYS");
  if (secrets) {
    try {
      const parsed = JSON.parse(secrets) as Record<string, string>;
      const key = parsed.default ?? Object.values(parsed)[0];
      if (key) return key;
    } catch {
      /* not JSON */
    }
  }
  return requireEnv("SUPABASE_SERVICE_ROLE_KEY");
}

/** Service-role client. Bypasses RLS — only use for trusted server-side work. */
export function adminClient(): SupabaseClient {
  return createClient(requireEnv("SUPABASE_URL"), serverKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function timingSafeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const x = enc.encode(a);
  const y = enc.encode(b);
  if (x.length !== y.length) return false;
  let diff = 0;
  for (let i = 0; i < x.length; i += 1) diff |= x[i] ^ y[i];
  return diff === 0;
}

/** True when the request carries the shared secret used by pg_cron jobs. */
export function isCronRequest(req: Request): boolean {
  const expected = Deno.env.get("CRON_SECRET");
  const provided = req.headers.get("x-cron-secret");
  return Boolean(expected && provided && expected.length >= 16 && timingSafeEqual(provided, expected));
}

/** Resolves the calling user from the Authorization bearer token (validated by Supabase Auth). */
export async function requireUser(req: Request): Promise<User> {
  const header = req.headers.get("Authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) throw new HttpError(401, "Missing access token");
  const { data, error } = await adminClient().auth.getUser(token);
  if (error || !data.user) throw new HttpError(401, "Invalid or expired session");
  return data.user;
}
