import type { TypedSupabaseClient } from "@/lib/supabase/client";
import type { BillReminderRow, NotificationRow, TablesInsert } from "@/types/database";

type Client = TypedSupabaseClient;

export type ReminderWithBill = BillReminderRow & {
  bills: { id: string; title: string; amount: number | null; currency: string; due_date: string | null; status: string } | null;
};

export async function listUpcomingReminders(supabase: Client, limit = 50): Promise<ReminderWithBill[]> {
  const { data, error } = await supabase
    .from("bill_reminders")
    .select("*, bills(id, title, amount, currency, due_date, status)")
    .in("status", ["pending", "processing"])
    .order("remind_at", { ascending: true })
    .limit(limit);
  if (error) throw error;
  return data as unknown as ReminderWithBill[];
}

export async function listRecentReminders(supabase: Client, limit = 30): Promise<BillReminderRow[]> {
  const { data, error } = await supabase
    .from("bill_reminders")
    .select("*")
    .in("status", ["sent", "failed", "skipped", "done"])
    .order("remind_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return data;
}

export async function listRemindersForBill(supabase: Client, billId: string): Promise<BillReminderRow[]> {
  const { data, error } = await supabase
    .from("bill_reminders")
    .select("*")
    .eq("bill_id", billId)
    .neq("status", "cancelled")
    .order("remind_at");
  if (error) throw error;
  return data;
}

/** Reminders firing between `from` and `to` (dashboard "today"). */
export async function listRemindersBetween(supabase: Client, from: string, to: string): Promise<BillReminderRow[]> {
  const { data, error } = await supabase
    .from("bill_reminders")
    .select("*")
    .gte("remind_at", from)
    .lt("remind_at", to)
    .neq("status", "cancelled")
    .order("remind_at");
  if (error) throw error;
  return data;
}

export async function createReminder(supabase: Client, input: TablesInsert<"bill_reminders">) {
  const { data, error } = await supabase.from("bill_reminders").insert(input).select("*").single();
  if (error) throw error;
  return data;
}

export async function cancelReminder(supabase: Client, id: string) {
  const { error } = await supabase.from("bill_reminders").update({ status: "cancelled" }).eq("id", id);
  if (error) throw error;
}

export async function completeReminder(supabase: Client, id: string) {
  const { error } = await supabase
    .from("bill_reminders")
    .update({ status: "done", completed_at: new Date().toISOString() })
    .eq("id", id);
  if (error) throw error;
}

export async function snoozeReminder(supabase: Client, id: string, minutes: number) {
  const { error } = await supabase.rpc("snooze_reminder", { p_id: id, p_minutes: minutes });
  if (error) throw error;
}

export async function markBillPaid(
  supabase: Client,
  billId: string,
  options: { paidOn: string; amount?: number; recordExpense: boolean; paymentMethodId: string | null },
): Promise<string | null> {
  const { data, error } = await supabase.rpc("mark_bill_paid", {
    p_bill_id: billId,
    p_paid_on: options.paidOn,
    p_amount: options.amount ?? null,
    p_record_expense: options.recordExpense,
    p_payment_method_id: options.paymentMethodId,
  });
  if (error) throw error;
  return data;
}

// ------------------------------------------------------------- notifications

export async function listNotifications(supabase: Client, limit = 40): Promise<NotificationRow[]> {
  const { data, error } = await supabase
    .from("notifications")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return data;
}

export async function countUnread(supabase: Client): Promise<number> {
  const { count, error } = await supabase
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .is("read_at", null);
  if (error) throw error;
  return count ?? 0;
}

export async function markNotificationsRead(supabase: Client, ids?: string[]) {
  let query = supabase.from("notifications").update({ read_at: new Date().toISOString() }).is("read_at", null);
  if (ids?.length) query = query.in("id", ids);
  const { error } = await query;
  if (error) throw error;
}

export async function deleteNotification(supabase: Client, id: string) {
  const { error } = await supabase.from("notifications").delete().eq("id", id);
  if (error) throw error;
}
