import type { TypedSupabaseClient } from "@/lib/supabase/client";
import { safeFileName } from "@/lib/files";
import type { BillDuplicateRow, BillRow, Json, TablesInsert, TablesUpdate } from "@/types/database";

type Client = TypedSupabaseClient;
export const BILLS_BUCKET = "bills";

export type BillFilter = "upcoming" | "overdue" | "paid" | "all";

export async function listBills(supabase: Client, filter: BillFilter, today: string): Promise<BillRow[]> {
  let query = supabase.from("bills").select("*").neq("status", "cancelled");
  if (filter === "upcoming") {
    query = query.eq("status", "unpaid").order("due_date", { ascending: true, nullsFirst: false });
  } else if (filter === "overdue") {
    query = query.eq("status", "unpaid").lt("due_date", today).order("due_date", { ascending: true });
  } else if (filter === "paid") {
    query = query.eq("status", "paid").order("paid_on", { ascending: false });
  } else {
    query = query.order("created_at", { ascending: false });
  }
  const { data, error } = await query.limit(200);
  if (error) throw error;
  return data;
}

export async function listUpcomingBills(supabase: Client, limit = 5): Promise<BillRow[]> {
  const { data, error } = await supabase
    .from("bills")
    .select("*")
    .eq("status", "unpaid")
    .not("due_date", "is", null)
    .order("due_date", { ascending: true })
    .limit(limit);
  if (error) throw error;
  return data;
}

export async function getBill(supabase: Client, id: string): Promise<BillRow> {
  const { data, error } = await supabase.from("bills").select("*").eq("id", id).single();
  if (error) throw error;
  return data;
}

export async function findBillDuplicates(
  supabase: Client,
  input: { merchant: string | null; billNumber: string | null; billDate: string | null; amount: number | null; excludeId?: string },
): Promise<BillDuplicateRow[]> {
  if (!input.merchant && !input.billNumber) return [];
  const { data, error } = await supabase.rpc("find_bill_duplicates", {
    p_merchant: input.merchant,
    p_bill_number: input.billNumber,
    p_bill_date: input.billDate,
    p_amount: input.amount,
    p_exclude: input.excludeId ?? null,
  });
  if (error) throw error;
  return data;
}

export async function uploadBillFile(supabase: Client, userId: string, billId: string, file: File): Promise<string> {
  const path = `${userId}/${billId}/${Date.now()}-${safeFileName(file.name, "bill")}`;
  const { error } = await supabase.storage.from(BILLS_BUCKET).upload(path, file, {
    contentType: file.type,
    upsert: false,
    cacheControl: "private, max-age=0",
  });
  if (error) throw error;
  return path;
}

export async function removeBillFile(supabase: Client, path: string | null | undefined) {
  if (!path) return;
  await supabase.storage.from(BILLS_BUCKET).remove([path]);
}

/** Short-lived signed URL for previewing/downloading a private attachment. */
export async function billFileUrl(supabase: Client, path: string, download = false): Promise<string> {
  const { data, error } = await supabase.storage
    .from(BILLS_BUCKET)
    .createSignedUrl(path, 300, download ? { download: true } : undefined);
  if (error) throw error;
  return data.signedUrl;
}

export async function createBill(supabase: Client, input: TablesInsert<"bills">): Promise<BillRow> {
  const { data, error } = await supabase.from("bills").insert(input).select("*").single();
  if (error) throw error;
  return data;
}

export async function updateBill(supabase: Client, id: string, patch: TablesUpdate<"bills">): Promise<BillRow> {
  const { data, error } = await supabase.from("bills").update(patch).eq("id", id).select("*").single();
  if (error) throw error;
  return data;
}

export async function deleteBill(supabase: Client, bill: Pick<BillRow, "id" | "attachment_path">) {
  const { error } = await supabase.from("bills").delete().eq("id", bill.id);
  if (error) throw error;
  await removeBillFile(supabase, bill.attachment_path);
}

export type SaveBillInput = {
  userId: string;
  bill: Omit<TablesInsert<"bills">, "id" | "user_id">;
  file?: File | null;
  recordExpense?: { paymentMethodId: string | null; spentOn: string } | null;
};

/**
 * Persists a bill the user has confirmed: uploads the original to the private
 * bucket, inserts the bill, and optionally records the expense. Rolls back the
 * upload/bill if a later step fails so nothing is left half-saved.
 */
export async function saveConfirmedBill(supabase: Client, input: SaveBillInput): Promise<BillRow> {
  const billId = crypto.randomUUID();
  let path: string | null = null;
  let created: BillRow | null = null;
  try {
    if (input.file) path = await uploadBillFile(supabase, input.userId, billId, input.file);
    created = await createBill(supabase, {
      ...input.bill,
      id: billId,
      user_id: input.userId,
      attachment_path: path,
      attachment_mime: input.file?.type ?? null,
      attachment_size: input.file?.size ?? null,
    });

    if (input.recordExpense && created.amount && created.amount > 0) {
      const { data: tx, error } = await supabase
        .from("transactions")
        .insert({
          user_id: input.userId,
          amount: created.amount,
          currency: created.currency,
          category_id: created.category_id,
          payment_method_id: input.recordExpense.paymentMethodId,
          merchant: created.merchant ?? created.title,
          description: created.description ?? created.title,
          spent_on: input.recordExpense.spentOn,
          origin: "bill",
          bill_id: created.id,
        })
        .select("id")
        .single();
      if (error) throw error;
      created = await updateBill(supabase, created.id, { transaction_id: tx.id });
    }
    return created;
  } catch (error) {
    if (created) await supabase.from("bills").delete().eq("id", created.id);
    if (path) await removeBillFile(supabase, path);
    throw error;
  }
}

/** Phase-3 mark-as-paid (phase 4 replaces this with the mark_bill_paid RPC). */
export async function markBillPaidSimple(
  supabase: Client,
  bill: BillRow,
  options: { paidOn: string; recordExpense: boolean; amount?: number; paymentMethodId?: string | null },
): Promise<BillRow> {
  let transactionId = bill.transaction_id;
  const amount = options.amount ?? bill.amount ?? 0;
  if (options.recordExpense && !transactionId && amount > 0) {
    const { data, error } = await supabase
      .from("transactions")
      .insert({
        user_id: bill.user_id,
        amount,
        currency: bill.currency,
        category_id: bill.category_id,
        payment_method_id: options.paymentMethodId ?? null,
        merchant: bill.merchant ?? bill.title,
        description: bill.description ?? bill.title,
        spent_on: options.paidOn,
        origin: "bill",
        bill_id: bill.id,
      })
      .select("id")
      .single();
    if (error) throw error;
    transactionId = data.id;
  }
  return updateBill(supabase, bill.id, {
    status: "paid",
    paid_on: options.paidOn,
    amount,
    transaction_id: transactionId,
  });
}

export function extractionJson(value: unknown): Json {
  return JSON.parse(JSON.stringify(value ?? null)) as Json;
}
