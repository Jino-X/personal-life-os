import { z } from "zod";

export const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date");
export const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Keep it under ${max} characters`)
    .optional()
    .transform((v) => (v ? v : null));
export const optionalUuid = z
  .string()
  .optional()
  .nullable()
  .transform((v) => (v && v !== "none" ? v : null))
  .pipe(z.uuid().nullable());

/** Accepts "1,250.50", "₹450", 450 … and returns a positive number with ≤ 2 decimals. */
export const moneySchema = z
  .union([z.string(), z.number()])
  .transform((v) => (typeof v === "number" ? v : Number.parseFloat(v.replace(/[^\d.-]/g, ""))))
  .pipe(
    z
      .number({ error: "Enter an amount" })
      .finite("Enter an amount")
      .positive("Amount must be more than zero")
      .max(99_999_999_999, "That amount is too large"),
  )
  .transform((v) => Math.round(v * 100) / 100);

export const expenseSchema = z.object({
  amount: moneySchema,
  spent_on: isoDate,
  category_id: optionalUuid,
  payment_method_id: optionalUuid,
  merchant: optionalText(120),
  description: optionalText(500),
  notes: optionalText(2000),
  tags: z
    .string()
    .optional()
    .transform((v) =>
      (v ?? "")
        .split(",")
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean)
        .slice(0, 20),
    ),
});
export type ExpenseFormValues = z.input<typeof expenseSchema>;
export type ExpenseInput = z.output<typeof expenseSchema>;

export const incomeSchema = z.object({
  amount: moneySchema,
  received_on: isoDate,
  source: z.string().trim().min(1, "Where did this come from?").max(120),
  category_id: optionalUuid,
  payment_method_id: optionalUuid,
  description: optionalText(500),
  notes: optionalText(2000),
  recurrence: z.enum(["none", "weekly", "monthly", "yearly"]),
});
export type IncomeFormValues = z.input<typeof incomeSchema>;
export type IncomeInput = z.output<typeof incomeSchema>;

export const categorySchema = z.object({
  name: z.string().trim().min(1, "Name the category").max(60),
  kind: z.enum(["expense", "income"]),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Pick a color"),
  icon: z.string().min(1).max(40),
});
export type CategoryInput = z.infer<typeof categorySchema>;

export const paymentMethodSchema = z.object({
  name: z.string().trim().min(1, "Name the payment method").max(60),
  method_type: z.enum(["cash", "upi", "debit_card", "credit_card", "net_banking", "wallet", "bank_transfer", "other"]),
});
export type PaymentMethodInput = z.infer<typeof paymentMethodSchema>;

export const budgetSchema = z.object({
  category_id: optionalUuid,
  amount: moneySchema,
  period: z.enum(["monthly", "yearly"]),
  alert_threshold: z.coerce.number().int().min(1).max(100),
});
export type BudgetFormValues = z.input<typeof budgetSchema>;
export type BudgetInput = z.output<typeof budgetSchema>;

export const savingsGoalSchema = z.object({
  name: z.string().trim().min(1, "Name your goal").max(80),
  target_amount: moneySchema,
  target_date: z
    .string()
    .optional()
    .transform((v) => (v ? v : null))
    .pipe(isoDate.nullable()),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  icon: z.string().min(1).max(40),
  notes: optionalText(1000),
});
export type SavingsGoalFormValues = z.input<typeof savingsGoalSchema>;
export type SavingsGoalInput = z.output<typeof savingsGoalSchema>;

export const contributionSchema = z.object({
  amount: moneySchema,
  direction: z.enum(["deposit", "withdraw"]),
  contributed_on: isoDate,
  note: optionalText(300),
});
export type ContributionFormValues = z.input<typeof contributionSchema>;
export type ContributionInput = z.output<typeof contributionSchema>;

export const CATEGORY_COLORS = [
  "#34d399",
  "#2dd4bf",
  "#38bdf8",
  "#60a5fa",
  "#818cf8",
  "#a78bfa",
  "#c084fc",
  "#e879f9",
  "#f472b6",
  "#fb7185",
  "#f87171",
  "#fb923c",
  "#f59e0b",
  "#facc15",
  "#a3e635",
  "#94a3b8",
] as const;

export const PAYMENT_METHOD_LABELS: Record<z.infer<typeof paymentMethodSchema>["method_type"], string> = {
  cash: "Cash",
  upi: "UPI",
  debit_card: "Debit card",
  credit_card: "Credit card",
  net_banking: "Net banking",
  wallet: "Wallet",
  bank_transfer: "Bank transfer",
  other: "Other",
};
