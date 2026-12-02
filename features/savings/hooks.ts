"use client";

import { mutate } from "swr";
import { getSupabase } from "@/lib/supabase/client";
import { keyMatches, useData } from "@/hooks/use-data";
import { getSavingsTrend, getTotalSaved, listContributions, listGoals } from "@/services/savings";

export const SAVINGS_KEY = "savings";

export function refreshSavings() {
  return mutate(keyMatches(SAVINGS_KEY));
}

export function useGoals(includeArchived = false) {
  return useData([SAVINGS_KEY, "goals", includeArchived], () => listGoals(getSupabase(), includeArchived));
}

export function useSavingsTrend(months = 12) {
  return useData([SAVINGS_KEY, "trend", months], () => getSavingsTrend(getSupabase(), months));
}

export function useTotalSaved() {
  return useData([SAVINGS_KEY, "total"], () => getTotalSaved(getSupabase()));
}

export function useContributions(goalId: string | null) {
  return useData(goalId ? [SAVINGS_KEY, "contributions", goalId] : null, () => listContributions(getSupabase(), goalId!));
}
