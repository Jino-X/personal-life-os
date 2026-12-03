/**
 * CORS: ALLOWED_ORIGINS is a comma-separated list (e.g. the Vercel URL and
 * http://localhost:3000). Falls back to APP_URL, then "*".
 */
function allowedOrigins(): string[] {
  const raw = Deno.env.get("ALLOWED_ORIGINS") ?? Deno.env.get("APP_URL") ?? "*";
  return raw.split(",").map((o) => o.trim().replace(/\/$/, "")).filter(Boolean);
}

export function corsHeaders(req?: Request): Record<string, string> {
  const allowed = allowedOrigins();
  const origin = req?.headers.get("Origin") ?? "";
  const allow = allowed.includes("*") ? "*" : allowed.includes(origin) ? origin : allowed[0];
  return {
    "Access-Control-Allow-Origin": allow,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    Vary: "Origin",
  };
}

export function json(body: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...extra },
  });
}

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function handle(fn: (req: Request) => Promise<Response>) {
  return async (req: Request): Promise<Response> => {
    const cors = corsHeaders(req);
    if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
    let response: Response;
    try {
      response = await fn(req);
    } catch (error) {
      if (error instanceof HttpError) response = json({ error: error.message }, error.status);
      else {
        console.error(error);
        response = json({ error: "Internal error" }, 500);
      }
    }
    for (const [key, value] of Object.entries(cors)) response.headers.set(key, value);
    return response;
  };
}
