import { z } from "zod";
import { DEBT_TYPES, type DebtDirection, type DebtType } from "@/types/database";
import { isoDate, moneySchema, optionalText, optionalUuid } from "@/schemas/finance";

const blank = (v: unknown) => v === undefined || v === null || (typeof v === "string" && v.trim() === "");

/** Optional positive amount: empty → null, otherwise the same rules as `moneySchema`. */
const optionalMoney = z
  .union([z.string(), z.number()])
  .nullable()
  .optional()
  .transform((v) => (blank(v) ? null : (v as string | number)))
  .pipe(moneySchema.nullable());

const optionalDate = z
  .string()
  .optional()
  .transform((v) => (v ? v : null))
  .pipe(isoDate.nullable());

/** Interest rate in percent (0–100). Empty → null. */
const optionalRate = z
  .union([z.string(), z.number()])
  .nullable()
  .optional()
  .transform((v) => (blank(v) ? null : typeof v === "number" ? v : Number.parseFloat(String(v).replace(/[^\d.]/g, ""))))
  .pipe(
    z
      .number({ error: "Enter a rate, e.g. 12" })
      .finite("Enter a rate, e.g. 12")
      .min(0, "Rate can't be negative")
      .max(100, "Rate must be 100% or less")
      .nullable(),
  )
  .transform((v) => (v === null ? null : Math.round(v * 1000) / 1000));

export const debtSchema = z
  .object({
    direction: z.enum(["borrowed", "lent"]),
    counterparty: z.string().trim().min(1, "Who is this with?").max(120, "Keep it under 120 characters"),
    debt_type: z.enum(DEBT_TYPES),
    principal: moneySchema,
    started_on: isoDate,
    due_date: optionalDate,
    interest_rate: optionalRate,
    interest_period: z.enum(["month", "year"]),
    installment_amount: optionalMoney,
    reminders_enabled: z.boolean(),
    reminder_offsets: z.array(z.number().int().min(0).max(60)).max(10),
    notes: optionalText(1000),
  })
  .superRefine((v, ctx) => {
    if (v.due_date && v.due_date < v.started_on) {
      ctx.addIssue({ code: "custom", path: ["due_date"], message: "The due date can't be before the start date" });
    }
  });
export type DebtFormValues = z.input<typeof debtSchema>;
export type DebtInput = z.output<typeof debtSchema>;

export const debtEntrySchema = z
  .object({
    entry_type: z.enum(["repayment", "addition"]),
    amount: moneySchema,
    interest_amount: optionalMoney,
    entry_on: isoDate,
    note: optionalText(300),
    record_expense: z.boolean(),
    payment_method_id: optionalUuid,
  })
  .superRefine((v, ctx) => {
    if (v.entry_type === "repayment" && v.interest_amount !== null && v.interest_amount > v.amount) {
      ctx.addIssue({ code: "custom", path: ["interest_amount"], message: "Interest can't be more than the amount paid" });
    }
  });
export type DebtEntryFormValues = z.input<typeof debtEntrySchema>;
export type DebtEntryInput = z.output<typeof debtEntrySchema>;

export const DEBT_TYPE_LABELS: Record<DebtType, string> = {
  personal: "Friends & family",
  bank_loan: "Bank loan",
  gold_loan: "Gold loan",
  credit_card: "Credit card",
  other: "Other",
};

/** Wording that changes with the direction of the money. */
export const DIRECTION_TEXT: Record<
  DebtDirection,
  {
    label: string;
    counterparty: string;
    amount: string;
    startedOn: string;
    dueDate: string;
    repayment: string;
    recordRepayment: string;
    addition: string;
    outstanding: string;
  }
> = {
  borrowed: {
    label: "Borrowed",
    counterparty: "Borrowed from",
    amount: "Amount borrowed",
    startedOn: "Borrowed on",
    dueDate: "Repay by",
    repayment: "Repayment",
    recordRepayment: "Record repayment",
    addition: "Borrowed more",
    outstanding: "You owe",
  },
  lent: {
    label: "Lent",
    counterparty: "Lent to",
    amount: "Amount lent",
    startedOn: "Lent on",
    dueDate: "Expected back by",
    repayment: "Payment received",
    recordRepayment: "Record payment received",
    addition: "Lent more",
    outstanding: "Owes you",
  },
};
