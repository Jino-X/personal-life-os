/**
 * Database types for the Supabase schema in supabase/migrations.
 *
 * Kept in the same shape as `supabase gen types typescript` output so it can
 * be regenerated with `npm run db:types` once a project is linked. Row types
 * are written out; Insert/Update are derived to keep the file maintainable.
 */

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

type Timestamps = { created_at: string; updated_at: string };

/** Insert = required keys + everything else optional. */
type InsertOf<Row, Required extends keyof Row> = Pick<Row, Required> & Partial<Omit<Row, Required>>;

type Table<Row, Required extends keyof Row> = {
  Row: Row;
  Insert: InsertOf<Row, Required>;
  Update: Partial<Row>;
  Relationships: [];
};

// ---------------------------------------------------------------------------
// Phase 1 — foundation
// ---------------------------------------------------------------------------

export type ProfileRow = {
  id: string;
  full_name: string | null;
  avatar_url: string | null;
  currency: string;
  locale: string;
  timezone: string;
  onboarded_at: string | null;
} & Timestamps;

export type ContentLanguage = "en" | "ta";
export type ThemePreference = "dark" | "light" | "system";

export type AppSettingsRow = {
  id: string;
  user_id: string;
  theme: ThemePreference;
  content_language: ContentLanguage;
  news_categories: string[];
  bible_translation_en: string;
  bible_translation_ta: string | null;
  bible_plan_id: string | null;
  bible_plan_started_on: string | null;
  bible_reminder_enabled: boolean;
  bible_reminder_time: string;
  bill_reminder_time: string;
  push_enabled: boolean;
  vault_auto_lock_minutes: number;
  assistant_voice_enabled: boolean;
  assistant_model: string | null;
} & Timestamps;

// ---------------------------------------------------------------------------
// Phase 2 — finance
// ---------------------------------------------------------------------------

export type CategoryKind = "expense" | "income";

export type ExpenseCategoryRow = {
  id: string;
  user_id: string;
  name: string;
  kind: CategoryKind;
  icon: string;
  color: string;
  is_default: boolean;
  archived: boolean;
  sort_order: number;
} & Timestamps;

export type PaymentMethodType =
  | "cash"
  | "upi"
  | "debit_card"
  | "credit_card"
  | "net_banking"
  | "wallet"
  | "bank_transfer"
  | "other";

export type PaymentMethodRow = {
  id: string;
  user_id: string;
  name: string;
  method_type: PaymentMethodType;
  is_default: boolean;
  archived: boolean;
} & Timestamps;

export type TransactionOrigin = "manual" | "bill" | "voice" | "import" | "offline";

export type TransactionRow = {
  id: string;
  user_id: string;
  amount: number;
  currency: string;
  category_id: string | null;
  payment_method_id: string | null;
  merchant: string | null;
  description: string | null;
  notes: string | null;
  tags: string[];
  spent_on: string;
  origin: TransactionOrigin;
  bill_id: string | null;
} & Timestamps;

export type Recurrence = "none" | "weekly" | "monthly" | "yearly";

export type IncomeRow = {
  id: string;
  user_id: string;
  amount: number;
  currency: string;
  source: string;
  category_id: string | null;
  payment_method_id: string | null;
  description: string | null;
  notes: string | null;
  received_on: string;
  recurrence: Recurrence;
  origin: Exclude<TransactionOrigin, "bill">;
} & Timestamps;

export type BudgetPeriod = "monthly" | "yearly";

export type BudgetRow = {
  id: string;
  user_id: string;
  category_id: string | null;
  amount: number;
  period: BudgetPeriod;
  alert_threshold: number;
  active: boolean;
} & Timestamps;

export type SavingsGoalStatus = "active" | "completed" | "archived";

export type SavingsGoalRow = {
  id: string;
  user_id: string;
  name: string;
  target_amount: number;
  current_amount: number;
  currency: string;
  target_date: string | null;
  icon: string;
  color: string;
  status: SavingsGoalStatus;
  notes: string | null;
  completed_at: string | null;
} & Timestamps;

export type SavingsContributionRow = {
  id: string;
  user_id: string;
  goal_id: string;
  amount: number;
  contributed_on: string;
  note: string | null;
} & Timestamps;

export type LedgerRow = {
  id: string;
  user_id: string;
  kind: "expense" | "income";
  amount: number;
  currency: string;
  occurred_on: string;
  title: string;
  merchant: string | null;
  description: string | null;
  notes: string | null;
  tags: string[];
  origin: TransactionOrigin;
  category_id: string | null;
  category_name: string | null;
  category_color: string | null;
  category_icon: string | null;
  payment_method_id: string | null;
  payment_method_name: string | null;
  created_at: string;
};

export type FinanceTotals = { income: number; expenses: number };
export type MonthlyFinanceRow = { month: string; income: number; expenses: number };
export type CategoryBreakdownRow = {
  category_id: string | null;
  name: string;
  color: string;
  icon: string;
  total: number;
  entries: number;
};
export type BudgetStatusRow = {
  budget_id: string;
  category_id: string | null;
  name: string;
  color: string;
  period: BudgetPeriod;
  amount: number;
  spent: number;
  alert_threshold: number;
};
export type SavingsTrendRow = { month: string; contributed: number; cumulative: number };

// ---------------------------------------------------------------------------
// Phase 3 — bills
// ---------------------------------------------------------------------------

export const BILL_TYPES = [
  "electricity",
  "internet",
  "phone",
  "rent",
  "credit_card",
  "subscription",
  "water",
  "gas",
  "insurance",
  "loan",
  "shopping",
  "food",
  "medical",
  "education",
  "other",
  "custom",
] as const;
export type BillType = (typeof BILL_TYPES)[number];
export type BillStatus = "unpaid" | "paid" | "cancelled";
export type BillRecurrence = "none" | "weekly" | "monthly" | "quarterly" | "yearly";
export type ExtractionSource = "webllm" | "heuristic" | "manual";

export type BillRow = {
  id: string;
  user_id: string;
  title: string;
  merchant: string | null;
  bill_number: string | null;
  bill_type: BillType;
  amount: number | null;
  subtotal: number | null;
  tax_amount: number | null;
  currency: string;
  bill_date: string | null;
  due_date: string | null;
  status: BillStatus;
  paid_on: string | null;
  category_id: string | null;
  transaction_id: string | null;
  description: string | null;
  recurrence: BillRecurrence;
  reminders_enabled: boolean;
  reminder_offsets: number[];
  reminder_time: string | null;
  attachment_path: string | null;
  attachment_mime: string | null;
  attachment_size: number | null;
  ocr_text: string | null;
  extraction: Json | null;
  extraction_source: ExtractionSource | null;
  needs_review: boolean;
  series_parent_id: string | null;
} & Timestamps;

export type BillDuplicateRow = {
  id: string;
  title: string;
  merchant: string | null;
  bill_number: string | null;
  bill_date: string | null;
  amount: number | null;
  status: BillStatus;
  match_reason: string;
};

// ---------------------------------------------------------------------------
// Phase 4 — reminders + notifications
// ---------------------------------------------------------------------------

export type ReminderKind = "auto" | "custom" | "standalone";
export type ReminderStatus = "pending" | "processing" | "sent" | "failed" | "cancelled" | "skipped" | "done";
export type ReminderRecurrence = "none" | "daily" | "weekly" | "monthly" | "yearly";

export type BillReminderRow = {
  id: string;
  user_id: string;
  bill_id: string | null;
  kind: ReminderKind;
  title: string;
  notes: string | null;
  remind_at: string;
  offset_days: number | null;
  recurrence: ReminderRecurrence;
  status: ReminderStatus;
  attempts: number;
  sent_at: string | null;
  completed_at: string | null;
  last_error: string | null;
} & Timestamps;

export type NotificationKind = "bill_reminder" | "reminder" | "bible" | "system" | "test";

export type NotificationRow = {
  id: string;
  user_id: string;
  reminder_id: string | null;
  bill_id: string | null;
  kind: NotificationKind;
  title: string;
  body: string | null;
  url: string | null;
  dedupe_key: string;
  channel: "push" | "in_app";
  status: "pending" | "sent" | "failed" | "in_app";
  provider_id: string | null;
  error: string | null;
  scheduled_for: string | null;
  sent_at: string | null;
  read_at: string | null;
  created_at: string;
};

export type Database = {
  public: {
    Tables: {
      profiles: Table<ProfileRow, "id">;
      app_settings: Table<AppSettingsRow, "user_id">;
      expense_categories: Table<ExpenseCategoryRow, "name">;
      payment_methods: Table<PaymentMethodRow, "name">;
      transactions: Table<TransactionRow, "amount">;
      income: Table<IncomeRow, "amount" | "source">;
      budgets: Table<BudgetRow, "amount">;
      savings_goals: Table<SavingsGoalRow, "name" | "target_amount">;
      savings_contributions: Table<SavingsContributionRow, "goal_id" | "amount">;
      bills: Table<BillRow, "title">;
      bill_reminders: Table<BillReminderRow, "title" | "remind_at">;
      notifications: Table<NotificationRow, "user_id" | "kind" | "title" | "dedupe_key">;
    };
    Views: {
      ledger: { Row: LedgerRow; Relationships: [] };
    };
    Functions: {
      ensure_user_bootstrap: { Args: Record<string, never>; Returns: undefined };
      finance_totals: { Args: { p_from: string; p_to: string }; Returns: FinanceTotals[] };
      finance_monthly: { Args: { p_months?: number; p_until?: string }; Returns: MonthlyFinanceRow[] };
      finance_category_breakdown: {
        Args: { p_from: string; p_to: string; p_kind?: CategoryKind };
        Returns: CategoryBreakdownRow[];
      };
      budget_status: { Args: { p_on?: string }; Returns: BudgetStatusRow[] };
      savings_trend: { Args: { p_months?: number }; Returns: SavingsTrendRow[] };
      find_bill_duplicates: {
        Args: {
          p_merchant: string | null;
          p_bill_number?: string | null;
          p_bill_date?: string | null;
          p_amount?: number | null;
          p_exclude?: string | null;
        };
        Returns: BillDuplicateRow[];
      };
      mark_bill_paid: {
        Args: {
          p_bill_id: string;
          p_paid_on?: string;
          p_amount?: number | null;
          p_record_expense?: boolean;
          p_payment_method_id?: string | null;
        };
        Returns: string | null;
      };
      snooze_reminder: { Args: { p_id: string; p_minutes?: number }; Returns: undefined };
    };
    Enums: { [_ in never]: never };
    CompositeTypes: { [_ in never]: never };
  };
};

type PublicSchema = Database["public"];
export type Tables<T extends keyof PublicSchema["Tables"]> = PublicSchema["Tables"][T]["Row"];
export type TablesInsert<T extends keyof PublicSchema["Tables"]> = PublicSchema["Tables"][T]["Insert"];
export type TablesUpdate<T extends keyof PublicSchema["Tables"]> = PublicSchema["Tables"][T]["Update"];
