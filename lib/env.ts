/**
 * Public, browser-safe configuration. Only values designed for browser use
 * (Supabase URL + publishable/anon key, OneSignal app id, LiveKit URL) live
 * here. Secrets (service role key, OneSignal REST key, LiveKit secret) are
 * only ever read inside Supabase Edge Functions.
 */
export const publicEnv = {
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
  supabaseKey:
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??
    "",
  siteUrl: process.env.NEXT_PUBLIC_SITE_URL ?? "",
  oneSignalAppId: process.env.NEXT_PUBLIC_ONESIGNAL_APP_ID ?? "",
  liveKitUrl: process.env.NEXT_PUBLIC_LIVEKIT_URL ?? "",
  allowSignup: (process.env.NEXT_PUBLIC_ALLOW_SIGNUP ?? "true") !== "false",
} as const;

export const isSupabaseConfigured = Boolean(publicEnv.supabaseUrl && publicEnv.supabaseKey);
export const isPushConfigured = Boolean(publicEnv.oneSignalAppId);
export const isLiveKitConfigured = Boolean(publicEnv.liveKitUrl);

export function functionsUrl(name: string): string {
  return `${publicEnv.supabaseUrl.replace(/\/$/, "")}/functions/v1/${name}`;
}
