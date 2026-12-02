import { create } from "zustand";

/**
 * App-wide entry points for create/edit dialogs. Any screen (dashboard quick
 * actions, the voice assistant, manifest shortcuts) opens a dialog through
 * this store; <QuickActionHost/> in the app shell renders it.
 */
export type ExpenseDefaults = {
  amount?: number | string;
  spent_on?: string;
  category_id?: string | null;
  payment_method_id?: string | null;
  merchant?: string;
  description?: string;
  notes?: string;
  tags?: string;
};

export type IncomeDefaults = {
  amount?: number | string;
  received_on?: string;
  source?: string;
  category_id?: string | null;
  description?: string;
};

export type QuickAction =
  | { type: "expense"; editId?: string; defaults?: ExpenseDefaults; origin?: "manual" | "voice" }
  | { type: "income"; editId?: string; defaults?: IncomeDefaults; origin?: "manual" | "voice" }
  | { type: "upload-bill" }
  | { type: "reminder"; defaults?: { title?: string; due_date?: string; bill_type?: string; amount?: number } }
  | { type: "secure-note"; defaults?: { title?: string; body?: string } }
  | { type: "study-material"; defaults?: { title?: string; url?: string } };

type QuickActionState = {
  action: QuickAction | null;
  open: (action: QuickAction) => void;
  close: () => void;
};

export const useQuickActions = create<QuickActionState>((set) => ({
  action: null,
  open: (action) => set({ action }),
  close: () => set({ action: null }),
}));
