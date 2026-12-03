"use client";

import { mutate } from "swr";
import { getSupabase } from "@/lib/supabase/client";
import { keyMatches, useData } from "@/hooks/use-data";
import { listDebtEntries, listDebts } from "@/services/debts";

export const DEBTS_KEY = "debts";

export function refreshDebts() {
  return mutate(keyMatches(DEBTS_KEY));
}

export function useDebts(includeSettled = false) {
  return useData([DEBTS_KEY, "list", includeSettled], () => listDebts(getSupabase(), includeSettled));
}

export function useDebtEntries(debtId: string | null) {
  return useData(debtId ? [DEBTS_KEY, "entries", debtId] : null, () => listDebtEntries(getSupabase(), debtId!));
}
