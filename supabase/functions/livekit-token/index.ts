/**
 * livekit-token — mints a short-lived LiveKit access token for the signed-in
 * user's private voice room. The LiveKit API secret stays server-side.
 */
import { requireUser } from "../_shared/auth.ts";
import { optionalEnv } from "../_shared/env.ts";
import { handle, HttpError, json } from "../_shared/http.ts";

function base64url(input: ArrayBuffer | Uint8Array | string): string {
  const bytes = typeof input === "string" ? new TextEncoder().encode(input) : new Uint8Array(input);
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function signJwt(payload: Record<string, unknown>, secret: string): Promise<string> {
  const header = base64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body = base64url(JSON.stringify(payload));
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${header}.${body}`));
  return `${header}.${body}.${base64url(signature)}`;
}

Deno.serve(
  handle(async (req) => {
    if (req.method !== "POST") throw new HttpError(405, "Method not allowed");
    const user = await requireUser(req);
    const apiKey = optionalEnv("LIVEKIT_API_KEY");
    const apiSecret = optionalEnv("LIVEKIT_API_SECRET");
    const url = optionalEnv("LIVEKIT_URL") ?? "";
    if (!apiKey || !apiSecret) throw new HttpError(501, "Realtime voice is not configured on the server.");

    const now = Math.floor(Date.now() / 1000);
    const room = `life-os-${user.id}`;
    const agentName = optionalEnv("LIVEKIT_AGENT_NAME");
    const token = await signJwt(
      {
        iss: apiKey,
        sub: user.id,
        name: "Life OS",
        nbf: now - 10,
        exp: now + 10 * 60,
        video: { room, roomJoin: true, canPublish: true, canSubscribe: true, canPublishData: true },
        ...(agentName ? { roomConfig: { agents: [{ agentName }] } } : {}),
      },
      apiSecret,
    );
    return json({ token, url, room });
  }),
);
