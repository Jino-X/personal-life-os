"use client";

import { mutate } from "swr";
import { getSupabase } from "@/lib/supabase/client";
import { keyMatches, useData } from "@/hooks/use-data";
import { toISODate } from "@/lib/format";
import { listBills, listUpcomingBills, type BillFilter } from "@/services/bills";

export const BILLS_KEY = "bills";

export function refreshBills() {
  return Promise.all([mutate(keyMatches(BILLS_KEY)), mutate(keyMatches("finance"))]);
}

export function useBills(filter: BillFilter) {
  const today = toISODate();
  return useData([BILLS_KEY, "list", filter, today], () => listBills(getSupabase(), filter, today));
}

export function useUpcomingBills(limit = 5) {
  return useData([BILLS_KEY, "upcoming", limit], () => listUpcomingBills(getSupabase(), limit));
}
