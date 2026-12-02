import { optionalEnv } from "./env.ts";

export type PushMessage = {
  externalId: string;
  title: string;
  body: string;
  url?: string;
  data?: Record<string, unknown>;
  /** Stable id so OneSignal itself drops duplicate sends. */
  idempotencyKey: string;
};

export type PushResult = { status: "sent"; providerId: string } | { status: "not_subscribed" } | { status: "failed"; error: string } | { status: "not_configured" };

/**
 * Sends a Web Push through OneSignal's REST API. The REST API key is a
 * Supabase secret and never reaches the browser.
 */
export async function sendPush(message: PushMessage): Promise<PushResult> {
  const appId = optionalEnv("ONESIGNAL_APP_ID");
  const apiKey = optionalEnv("ONESIGNAL_REST_API_KEY");
  if (!appId || !apiKey) return { status: "not_configured" };

  const appUrl = optionalEnv("APP_URL") ?? "";
  const response = await fetch("https://api.onesignal.com/notifications?c=push", {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8", Authorization: `Key ${apiKey}` },
    body: JSON.stringify({
      app_id: appId,
      target_channel: "push",
      include_aliases: { external_id: [message.externalId] },
      headings: { en: message.title },
      contents: { en: message.body },
      web_url: message.url ? new URL(message.url, appUrl || "https://localhost").toString() : undefined,
      chrome_web_icon: appUrl ? `${appUrl}/icons/icon-192.png` : undefined,
      chrome_web_badge: appUrl ? `${appUrl}/icons/badge-72.png` : undefined,
      data: message.data,
      idempotency_key: message.idempotencyKey,
      ttl: 60 * 60 * 24,
    }),
  });

  const payload = (await response.json().catch(() => ({}))) as { id?: string; errors?: unknown };
  if (!response.ok) {
    return { status: "failed", error: `OneSignal ${response.status}: ${JSON.stringify(payload.errors ?? payload).slice(0, 300)}` };
  }
  const errors = JSON.stringify(payload.errors ?? "");
  if (!payload.id || /not subscribed|invalid_aliases|No subscribed/i.test(errors)) return { status: "not_subscribed" };
  return { status: "sent", providerId: payload.id };
}
