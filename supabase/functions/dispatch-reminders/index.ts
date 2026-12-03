/**
 * dispatch-reminders — invoked every 5 minutes by Supabase Cron (pg_cron +
 * pg_net, see migrations/*_cron_jobs.sql).
 *
 * 1. Atomically claims due reminders (FOR UPDATE SKIP LOCKED) so concurrent
 *    runs never pick the same row.
 * 2. Inserts a notifications row keyed by (user_id, dedupe_key) *before*
 *    sending — if the insert conflicts, the reminder was already delivered
 *    and is skipped. OneSignal also receives the row id as idempotency key.
 * 3. Sends Web Push through OneSignal (REST key stays server-side), records
 *    the outcome and schedules the next occurrence of recurring reminders.
 * 4. Sends daily Bible reading reminders in the user's language.
 */
import { adminClient, isCronRequest } from "../_shared/auth.ts";
import { handle, HttpError, json } from "../_shared/http.ts";
import { sendPush, type PushResult } from "../_shared/onesignal.ts";
import type { SupabaseClient } from "../_shared/deps.ts";

type DueReminder = {
  id: string;
  user_id: string;
  bill_id: string | null;
  kind: "auto" | "custom" | "standalone";
  title: string;
  notes: string | null;
  remind_at: string;
  offset_days: number | null;
  bill_amount: number | null;
  bill_currency: string | null;
  bill_due_date: string | null;
  push_enabled: boolean;
  /** Set for borrowed/lent money reminders. */
  debt_id?: string | null;
  debt_direction?: "borrowed" | "lent" | null;
  debt_outstanding?: number | null;
  debt_currency?: string | null;
  debt_due_date?: string | null;
};

type BibleDue = { user_id: string; local_date: string; push_enabled: boolean; content_language: "en" | "ta" };

function money(amount: number | null, currency: string | null): string {
  if (amount === null || amount === undefined) return "";
  try {
    return new Intl.NumberFormat(currency === "INR" || !currency ? "en-IN" : "en", {
      style: "currency",
      currency: currency ?? "INR",
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${currency ?? ""} ${amount}`;
  }
}

function dueText(dueDate: string | null | undefined): string {
  if (!dueDate) return "";
  const due = new Date(`${dueDate}T00:00:00Z`);
  const today = new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00Z`);
  const days = Math.round((due.getTime() - today.getTime()) / 86400000);
  if (days < 0) return `overdue by ${-days} day${days === -1 ? "" : "s"}`;
  if (days === 0) return "due today";
  if (days === 1) return "due tomorrow";
  return `due in ${days} days`;
}

function compose(r: DueReminder): { title: string; body: string; url: string; kind: "bill_reminder" | "reminder" } {
  if (r.bill_id) {
    const when = dueText(r.bill_due_date);
    const amount = money(r.bill_amount, r.bill_currency);
    const dateLabel = r.bill_due_date
      ? new Date(`${r.bill_due_date}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" })
      : "";
    return {
      kind: "bill_reminder",
      title: `${r.title}${when ? ` — ${when}` : ""}`,
      body: [amount, dateLabel && `due ${dateLabel}`, r.notes].filter(Boolean).join(" · ") || "Tap to view or mark it paid.",
      url: `/bills?bill=${r.bill_id}`,
    };
  }
  if (r.debt_id) {
    const when = dueText(r.debt_due_date);
    const amount = money(r.debt_outstanding ?? null, r.debt_currency ?? null);
    return {
      kind: "reminder",
      title: `${r.title}${when ? ` — ${when}` : ""}`,
      body:
        [amount && `${amount} ${r.debt_direction === "lent" ? "still owed to you" : "outstanding"}`, r.notes].filter(Boolean).join(" · ") ||
        "Tap to record a payment.",
      url: `/debts?debt=${r.debt_id}`,
    };
  }
  return { kind: "reminder", title: r.title, body: r.notes || "Reminder from Life OS", url: "/bills?tab=reminders" };
}

async function deliver(
  db: SupabaseClient,
  input: {
    userId: string;
    dedupeKey: string;
    kind: "bill_reminder" | "reminder" | "bible";
    title: string;
    body: string;
    url: string;
    reminderId?: string;
    billId?: string | null;
    scheduledFor?: string;
    pushEnabled: boolean;
  },
): Promise<"sent" | "in_app" | "duplicate" | "failed"> {
  const { data: inserted, error } = await db
    .from("notifications")
    .upsert(
      {
        user_id: input.userId,
        reminder_id: input.reminderId ?? null,
        bill_id: input.billId ?? null,
        kind: input.kind,
        title: input.title.slice(0, 200),
        body: input.body.slice(0, 1000),
        url: input.url,
        dedupe_key: input.dedupeKey,
        channel: input.pushEnabled ? "push" : "in_app",
        status: "pending",
        scheduled_for: input.scheduledFor ?? new Date().toISOString(),
      },
      { onConflict: "user_id,dedupe_key", ignoreDuplicates: true },
    )
    .select("id");
  if (error) throw error;
  const notificationId = inserted?.[0]?.id as string | undefined;
  if (!notificationId) return "duplicate";

  let result: PushResult = { status: "not_configured" };
  if (input.pushEnabled) {
    result = await sendPush({
      externalId: input.userId,
      title: input.title,
      body: input.body,
      url: input.url,
      data: { notificationId, url: input.url },
      idempotencyKey: notificationId,
    });
  }

  const status = result.status === "sent" ? "sent" : result.status === "failed" ? "failed" : "in_app";
  await db
    .from("notifications")
    .update({
      status,
      channel: result.status === "sent" ? "push" : "in_app",
      provider_id: result.status === "sent" ? result.providerId : null,
      error: result.status === "failed" ? result.error.slice(0, 500) : null,
      sent_at: new Date().toISOString(),
    })
    .eq("id", notificationId);
  return status;
}

const BIBLE_TEXT = {
  en: { title: "📖 Today's Bible reading", body: "Your verse of the day and reading plan are ready." },
  ta: { title: "📖 இன்றைய வேத வாசிப்பு", body: "இன்றைய வசனமும் வாசிப்புத் திட்டமும் தயாராக உள்ளன." },
};

Deno.serve(
  handle(async (req) => {
    if (!isCronRequest(req)) throw new HttpError(401, "Unauthorized");
    const db = adminClient();
    const summary = { claimed: 0, sent: 0, in_app: 0, duplicate: 0, failed: 0, bible: 0 };

    const { data: due, error } = await db.rpc("claim_due_reminders", { p_limit: 200 });
    if (error) throw error;
    const reminders = (due ?? []) as DueReminder[];
    summary.claimed = reminders.length;

    for (const reminder of reminders) {
      try {
        const message = compose(reminder);
        const outcome = await deliver(db, {
          userId: reminder.user_id,
          dedupeKey: `reminder:${reminder.id}:${new Date(reminder.remind_at).getTime()}`,
          kind: message.kind,
          title: message.title,
          body: message.body,
          url: message.url,
          reminderId: reminder.id,
          billId: reminder.bill_id,
          scheduledFor: reminder.remind_at,
          pushEnabled: reminder.push_enabled,
        });
        summary[outcome] += 1;
        await db.rpc("finalize_reminder", {
          p_id: reminder.id,
          p_status: outcome === "failed" ? "failed" : "sent",
          p_error: outcome === "failed" ? "Push delivery failed" : null,
        });
      } catch (err) {
        summary.failed += 1;
        console.error("reminder dispatch failed", reminder.id, err);
        // Back to pending so the next run retries (claim caps attempts at 5).
        await db.rpc("finalize_reminder", { p_id: reminder.id, p_status: "pending", p_error: String(err).slice(0, 500) });
      }
    }

    const { data: bibleDue, error: bibleError } = await db.rpc("due_bible_reminders");
    if (bibleError) throw bibleError;
    for (const row of (bibleDue ?? []) as BibleDue[]) {
      const text = BIBLE_TEXT[row.content_language] ?? BIBLE_TEXT.en;
      const outcome = await deliver(db, {
        userId: row.user_id,
        dedupeKey: `bible:${row.local_date}`,
        kind: "bible",
        title: text.title,
        body: text.body,
        url: "/bible",
        pushEnabled: row.push_enabled,
      });
      if (outcome !== "duplicate") summary.bible += 1;
    }

    return json({ ok: true, ...summary });
  }),
);
