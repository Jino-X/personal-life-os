import type { TypedSupabaseClient } from "@/lib/supabase/client";
import type { DebtEntryRow, DebtEntryType, DebtRow, TablesInsert, TablesUpdate } from "@/types/database";

type Client = TypedSupabaseClient;

const NUMERIC_FIELDS = [
  "principal",
  "interest_rate",
  "installment_amount",
  "additional_amount",
  "repaid_amount",
  "interest_paid",
  "outstanding",
] as const;

/** PostgREST may return numeric columns as strings; normalise to numbers. */
function normalise(row: DebtRow): DebtRow {
  const out = { ...row };
  for (const key of NUMERIC_FIELDS) {
    const value = out[key] as number | string | null;
    (out as Record<string, unknown>)[key] = value === null ? null : Number(value);
  }
  return out;
}

export async function listDebts(supabase: Client, includeSettled = false): Promise<DebtRow[]> {
  let query = supabase
    .from("debts")
    .select("*")
    .order("status")
    .order("due_date", { ascending: true, nullsFirst: false })
    .order("created_at", { ascending: false });
  if (!includeSettled) query = query.eq("status", "active");
  const { data, error } = await query;
  if (error) throw error;
  return data.map(normalise);
}

export async function createDebt(supabase: Client, input: TablesInsert<"debts">): Promise<DebtRow> {
  const { data, error } = await supabase.from("debts").insert(input).select("*").single();
  if (error) throw error;
  return normalise(data);
}

export async function updateDebt(supabase: Client, id: string, patch: TablesUpdate<"debts">): Promise<DebtRow> {
  const { data, error } = await supabase.from("debts").update(patch).eq("id", id).select("*").single();
  if (error) throw error;
  return normalise(data);
}

export async function deleteDebt(supabase: Client, id: string) {
  const { error } = await supabase.from("debts").delete().eq("id", id);
  if (error) throw error;
}

export async function listDebtEntries(supabase: Client, debtId: string): Promise<DebtEntryRow[]> {
  const { data, error } = await supabase
    .from("debt_entries")
    .select("*")
    .eq("debt_id", debtId)
    .order("entry_on", { ascending: false })
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data.map((e) => ({ ...e, amount: Number(e.amount), interest_amount: Number(e.interest_amount) }));
}

/**
 * Records a repayment or a further amount. For a repayment of borrowed money,
 * `recordExpense` also adds the expense to Finance in the same transaction.
 */
export async function addDebtEntry(
  supabase: Client,
  input: {
    debtId: string;
    type: DebtEntryType;
    amount: number;
    entryOn: string;
    interest?: number | null;
    note?: string | null;
    recordExpense?: boolean;
    paymentMethodId?: string | null;
  },
): Promise<string> {
  const { data, error } = await supabase.rpc("add_debt_entry", {
    p_debt_id: input.debtId,
    p_entry_type: input.type,
    p_amount: input.amount,
    p_entry_on: input.entryOn,
    p_interest: input.type === "repayment" ? (input.interest ?? 0) : 0,
    p_note: input.note ?? null,
    p_record_expense: input.recordExpense ?? false,
    p_payment_method_id: input.paymentMethodId ?? null,
    p_id: crypto.randomUUID(),
  });
  if (error) throw error;
  return data;
}

/** Deletes an entry. A linked expense in Finance is removed with it (database trigger). */
export async function deleteDebtEntry(supabase: Client, id: string) {
  const { error } = await supabase.from("debt_entries").delete().eq("id", id);
  if (error) throw error;
}
