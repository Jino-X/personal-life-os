/**
 * push-test — lets the signed-in user send a test push to their own devices
 * from Settings. Requires a valid user JWT; rate limited to one per minute.
 */
import { adminClient, requireUser } from "../_shared/auth.ts";
import { handle, HttpError, json } from "../_shared/http.ts";
import { sendPush } from "../_shared/onesignal.ts";

Deno.serve(
  handle(async (req) => {
    if (req.method !== "POST") throw new HttpError(405, "Method not allowed");
    const user = await requireUser(req);
    const db = adminClient();

    const since = new Date(Date.now() - 60_000).toISOString();
    const { count } = await db
      .from("notifications")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .eq("kind", "test")
      .gte("created_at", since);
    if ((count ?? 0) > 0) throw new HttpError(429, "Please wait a minute before sending another test.");

    const { data: row, error } = await db
      .from("notifications")
      .insert({
        user_id: user.id,
        kind: "test",
        title: "Life OS notifications are working ✅",
        body: "You'll get bill and reading reminders like this one.",
        url: "/settings#notifications",
        dedupe_key: `test:${crypto.randomUUID()}`,
        status: "pending",
      })
      .select("id")
      .single();
    if (error) throw error;

    const result = await sendPush({
      externalId: user.id,
      title: "Life OS notifications are working ✅",
      body: "You'll get bill and reading reminders like this one.",
      url: "/settings#notifications",
      idempotencyKey: row.id,
    });

    await db
      .from("notifications")
      .update({
        status: result.status === "sent" ? "sent" : result.status === "failed" ? "failed" : "in_app",
        channel: result.status === "sent" ? "push" : "in_app",
        provider_id: result.status === "sent" ? result.providerId : null,
        error: result.status === "failed" ? result.error : null,
        sent_at: new Date().toISOString(),
      })
      .eq("id", row.id);

    return json({ ok: result.status === "sent", result: result.status });
  }),
);
