import { connection } from "next/server";
import pkg from "@/package.json";

/** Liveness probe for uptime monitors. Exposes no configuration or secrets. */
export async function GET() {
  await connection();
  return Response.json(
    { ok: true, app: "personal-life-os", version: pkg.version, time: new Date().toISOString() },
    { headers: { "Cache-Control": "no-store" } },
  );
}
