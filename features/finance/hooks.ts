"use client";

import useSWRInfinite from "swr/infinite";
import { mutate } from "swr";
import { getSupabase } from "@/lib/supabase/client";
import { useData, keyMatches } from "@/hooks/use-data";
import { useUserId } from "@/components/providers/auth-provider";
import {
  getBudgetStatus,
  getCategoryBreakdown,
  getMonthly,
  getTotals,
  listBudgets,
  listCategories,
  listLedger,
  listPaymentMethods,
  type LedgerFilters,
} from "@/services/finance";
import type { CategoryKind, LedgerRow } from "@/types/database";

export const FINANCE_KEY = "finance";

/** Revalidates every finance query (ledger, totals, charts, budgets). */
export function refreshFinance() {
  return mutate(keyMatches(FINANCE_KEY));
}

export function useCategories(kind?: CategoryKind) {
  return useData([FINANCE_KEY, "categories", kind ?? "all"], () => listCategories(getSupabase(), kind));
}

export function usePaymentMethods() {
  return useData([FINANCE_KEY, "payment-methods"], () => listPaymentMethods(getSupabase()));
}

export function useTotals(from: string, to: string) {
  return useData([FINANCE_KEY, "totals", from, to], () => getTotals(getSupabase(), from, to));
}

export function useMonthly(months = 12, until?: string) {
  return useData([FINANCE_KEY, "monthly", months, until ?? "now"], () => getMonthly(getSupabase(), months, until));
}

export function useCategoryBreakdown(from: string, to: string, kind: CategoryKind = "expense") {
  return useData([FINANCE_KEY, "breakdown", from, to, kind], () => getCategoryBreakdown(getSupabase(), from, to, kind));
}

export function useBudgetStatus(on?: string) {
  return useData([FINANCE_KEY, "budget-status", on ?? "today"], () => getBudgetStatus(getSupabase(), on));
}

export function useBudgets() {
  return useData([FINANCE_KEY, "budgets"], () => listBudgets(getSupabase()));
}

const PAGE_SIZE = 30;

/** Paginated ledger ("Load more") with server-side filtering. */
export function useLedger(filters: LedgerFilters) {
  const userId = useUserId();
  const result = useSWRInfinite<{ rows: LedgerRow[]; count: number }>(
    (index, previous: { rows: LedgerRow[] } | null) => {
      if (!userId) return null;
      if (previous && previous.rows.length < PAGE_SIZE) return null;
      return [userId, FINANCE_KEY, "ledger", JSON.stringify(filters), index];
    },
    (key: readonly unknown[]) => listLedger(getSupabase(), filters, Number(key[4]), PAGE_SIZE),
    { revalidateFirstPage: true },
  );
  const rows = result.data?.flatMap((p) => p.rows) ?? [];
  const total = result.data?.[0]?.count ?? 0;
  const hasMore = rows.length < total;
  return { ...result, rows, total, hasMore, loadMore: () => result.setSize(result.size + 1) };
}
