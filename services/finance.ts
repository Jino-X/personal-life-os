import type { TypedSupabaseClient } from "@/lib/supabase/client";
import type {
  BudgetRow,
  BudgetStatusRow,
  CategoryBreakdownRow,
  CategoryKind,
  ExpenseCategoryRow,
  FinanceTotals,
  IncomeRow,
  LedgerRow,
  MonthlyFinanceRow,
  PaymentMethodRow,
  TablesInsert,
  TablesUpdate,
  TransactionRow,
} from "@/types/database";

type Client = TypedSupabaseClient;

// ----------------------------------------------------------------- categories

export async function listCategories(supabase: Client, kind?: CategoryKind): Promise<ExpenseCategoryRow[]> {
  let query = supabase.from("expense_categories").select("*").order("sort_order").order("name");
  if (kind) query = query.eq("kind", kind);
  const { data, error } = await query;
  if (error) throw error;
  return data;
}

export async function createCategory(supabase: Client, input: TablesInsert<"expense_categories">) {
  const { data, error } = await supabase.from("expense_categories").insert(input).select("*").single();
  if (error) throw error;
  return data;
}

export async function updateCategory(supabase: Client, id: string, patch: TablesUpdate<"expense_categories">) {
  const { data, error } = await supabase.from("expense_categories").update(patch).eq("id", id).select("*").single();
  if (error) throw error;
  return data;
}

export async function deleteCategory(supabase: Client, id: string) {
  const { error } = await supabase.from("expense_categories").delete().eq("id", id);
  if (error) throw error;
}

// ----------------------------------------------------------- payment methods

export async function listPaymentMethods(supabase: Client): Promise<PaymentMethodRow[]> {
  const { data, error } = await supabase.from("payment_methods").select("*").order("is_default", { ascending: false }).order("name");
  if (error) throw error;
  return data;
}

export async function createPaymentMethod(supabase: Client, input: TablesInsert<"payment_methods">) {
  const { data, error } = await supabase.from("payment_methods").insert(input).select("*").single();
  if (error) throw error;
  return data;
}

export async function updatePaymentMethod(supabase: Client, id: string, patch: TablesUpdate<"payment_methods">) {
  const { data, error } = await supabase.from("payment_methods").update(patch).eq("id", id).select("*").single();
  if (error) throw error;
  return data;
}

export async function deletePaymentMethod(supabase: Client, id: string) {
  const { error } = await supabase.from("payment_methods").delete().eq("id", id);
  if (error) throw error;
}

// -------------------------------------------------------------------- ledger

export type LedgerFilters = {
  from?: string;
  to?: string;
  kind?: "all" | "expense" | "income";
  categoryId?: string | null;
  paymentMethodId?: string | null;
  search?: string;
};

/** Escapes PostgREST filter metacharacters in free-text search. */
function sanitizeSearch(term: string): string {
  return term.replace(/[%_,()*\\:."']/g, " ").trim().slice(0, 80);
}

export async function listLedger(
  supabase: Client,
  filters: LedgerFilters,
  page = 0,
  pageSize = 30,
): Promise<{ rows: LedgerRow[]; count: number }> {
  let query = supabase
    .from("ledger")
    .select("*", { count: "exact" })
    .order("occurred_on", { ascending: false })
    .order("created_at", { ascending: false })
    .range(page * pageSize, page * pageSize + pageSize - 1);

  if (filters.from) query = query.gte("occurred_on", filters.from);
  if (filters.to) query = query.lte("occurred_on", filters.to);
  if (filters.kind && filters.kind !== "all") query = query.eq("kind", filters.kind);
  if (filters.categoryId) query = query.eq("category_id", filters.categoryId);
  if (filters.paymentMethodId) query = query.eq("payment_method_id", filters.paymentMethodId);
  const term = filters.search ? sanitizeSearch(filters.search) : "";
  if (term) {
    query = query.or(
      `title.ilike.%${term}%,description.ilike.%${term}%,notes.ilike.%${term}%,category_name.ilike.%${term}%`,
    );
  }

  const { data, error, count } = await query;
  if (error) throw error;
  return { rows: data, count: count ?? data.length };
}

/** All ledger rows for a range (used by CSV/PDF export), fetched in pages. */
export async function listLedgerForExport(supabase: Client, filters: LedgerFilters): Promise<LedgerRow[]> {
  const rows: LedgerRow[] = [];
  for (let page = 0; page < 50; page += 1) {
    const result = await listLedger(supabase, filters, page, 500);
    rows.push(...result.rows);
    if (result.rows.length < 500) break;
  }
  return rows;
}

// ---------------------------------------------------------- expenses/income

export async function createExpense(supabase: Client, input: TablesInsert<"transactions">): Promise<TransactionRow> {
  const { data, error } = await supabase.from("transactions").insert(input).select("*").single();
  if (error) throw error;
  return data;
}

export async function updateExpense(supabase: Client, id: string, patch: TablesUpdate<"transactions">) {
  const { data, error } = await supabase.from("transactions").update(patch).eq("id", id).select("*").single();
  if (error) throw error;
  return data;
}

export async function deleteExpense(supabase: Client, id: string) {
  const { error } = await supabase.from("transactions").delete().eq("id", id);
  if (error) throw error;
}

export async function getExpense(supabase: Client, id: string): Promise<TransactionRow> {
  const { data, error } = await supabase.from("transactions").select("*").eq("id", id).single();
  if (error) throw error;
  return data;
}

export async function createIncome(supabase: Client, input: TablesInsert<"income">): Promise<IncomeRow> {
  const { data, error } = await supabase.from("income").insert(input).select("*").single();
  if (error) throw error;
  return data;
}

export async function updateIncome(supabase: Client, id: string, patch: TablesUpdate<"income">) {
  const { data, error } = await supabase.from("income").update(patch).eq("id", id).select("*").single();
  if (error) throw error;
  return data;
}

export async function deleteIncome(supabase: Client, id: string) {
  const { error } = await supabase.from("income").delete().eq("id", id);
  if (error) throw error;
}

export async function getIncome(supabase: Client, id: string): Promise<IncomeRow> {
  const { data, error } = await supabase.from("income").select("*").eq("id", id).single();
  if (error) throw error;
  return data;
}

// ------------------------------------------------------------------- reports

export async function getTotals(supabase: Client, from: string, to: string): Promise<FinanceTotals> {
  const { data, error } = await supabase.rpc("finance_totals", { p_from: from, p_to: to });
  if (error) throw error;
  const row = data[0];
  return { income: Number(row?.income ?? 0), expenses: Number(row?.expenses ?? 0) };
}

export async function getMonthly(supabase: Client, months = 12, until?: string): Promise<MonthlyFinanceRow[]> {
  const { data, error } = await supabase.rpc("finance_monthly", { p_months: months, ...(until ? { p_until: until } : {}) });
  if (error) throw error;
  return data.map((r) => ({ month: r.month, income: Number(r.income), expenses: Number(r.expenses) }));
}

export async function getCategoryBreakdown(
  supabase: Client,
  from: string,
  to: string,
  kind: CategoryKind = "expense",
): Promise<CategoryBreakdownRow[]> {
  const { data, error } = await supabase.rpc("finance_category_breakdown", { p_from: from, p_to: to, p_kind: kind });
  if (error) throw error;
  return data.map((r) => ({ ...r, total: Number(r.total), entries: Number(r.entries) }));
}

export async function getBudgetStatus(supabase: Client, on?: string): Promise<BudgetStatusRow[]> {
  const { data, error } = await supabase.rpc("budget_status", on ? { p_on: on } : {});
  if (error) throw error;
  return data.map((r) => ({ ...r, amount: Number(r.amount), spent: Number(r.spent) }));
}

// ------------------------------------------------------------------- budgets

export async function listBudgets(supabase: Client): Promise<BudgetRow[]> {
  const { data, error } = await supabase.from("budgets").select("*").order("created_at");
  if (error) throw error;
  return data;
}

export async function saveBudget(supabase: Client, input: TablesInsert<"budgets">, id?: string): Promise<BudgetRow> {
  const query = id
    ? supabase.from("budgets").update(input).eq("id", id)
    : supabase.from("budgets").insert(input);
  const { data, error } = await query.select("*").single();
  if (error) throw error;
  return data;
}

export async function deleteBudget(supabase: Client, id: string) {
  const { error } = await supabase.from("budgets").delete().eq("id", id);
  if (error) throw error;
}
