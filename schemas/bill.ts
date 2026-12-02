import { z } from "zod";
import { BILL_TYPES } from "@/types/database";
import { moneySchema } from "@/schemas/finance";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** Strict shape of an extraction result (from WebLLM or the heuristic parser). */
export const billExtractionSchema = z.object({
  merchant: z.string().trim().min(1).max(160).nullable(),
  bill_number: z.string().trim().min(1).max(80).nullable(),
  bill_date: isoDate.nullable(),
  due_date: isoDate.nullable(),
  total_amount: z.number().nonnegative().max(99_999_999_999).nullable(),
  subtotal: z.number().nonnegative().max(99_999_999_999).nullable(),
  tax_amount: z.number().nonnegative().max(99_999_999_999).nullable(),
  currency: z.string().regex(/^[A-Z]{3}$/).nullable(),
  category: z.string().trim().max(60).nullable(),
  bill_type: z.enum(BILL_TYPES).nullable(),
  payment_status: z.enum(["paid", "unpaid", "unknown"]),
  description: z.string().trim().max(500).nullable(),
});
export type BillExtraction = z.infer<typeof billExtractionSchema>;
export type ExtractionField = keyof BillExtraction;

/** JSON schema handed to WebLLM for constrained decoding. */
export const BILL_EXTRACTION_JSON_SCHEMA = {
  type: "object",
  properties: {
    merchant: { type: ["string", "null"] },
    bill_number: { type: ["string", "null"] },
    bill_date: { type: ["string", "null"], description: "YYYY-MM-DD" },
    due_date: { type: ["string", "null"], description: "YYYY-MM-DD" },
    total_amount: { type: ["number", "null"] },
    subtotal: { type: ["number", "null"] },
    tax_amount: { type: ["number", "null"] },
    currency: { type: ["string", "null"], description: "ISO 4217 code such as INR" },
    category: { type: ["string", "null"] },
    bill_type: { type: ["string", "null"], enum: [...BILL_TYPES, null] },
    payment_status: { type: "string", enum: ["paid", "unpaid", "unknown"] },
    description: { type: ["string", "null"] },
  },
  required: [
    "merchant",
    "bill_number",
    "bill_date",
    "due_date",
    "total_amount",
    "subtotal",
    "tax_amount",
    "currency",
    "category",
    "bill_type",
    "payment_status",
    "description",
  ],
} as const;

const optionalMoney = z
  .union([z.string(), z.number(), z.null()])
  .optional()
  .transform((v) => {
    if (v === null || v === undefined || v === "") return null;
    const n = typeof v === "number" ? v : Number.parseFloat(String(v).replace(/[^\d.-]/g, ""));
    return Number.isFinite(n) ? Math.round(n * 100) / 100 : Number.NaN;
  })
  .refine((v) => v === null || (v >= 0 && v < 99_999_999_999), "Enter a valid amount");

const optionalDate = z
  .string()
  .optional()
  .transform((v) => (v ? v : null))
  .pipe(isoDate.nullable());

/** The editable review form the user confirms before anything is saved. */
export const billFormSchema = z
  .object({
    title: z.string().trim().min(1, "Give the bill a name").max(160),
    merchant: z.string().trim().max(160).optional().transform((v) => v || null),
    bill_number: z.string().trim().max(80).optional().transform((v) => v || null),
    bill_type: z.enum(BILL_TYPES),
    amount: optionalMoney,
    subtotal: optionalMoney,
    tax_amount: optionalMoney,
    currency: z.string().regex(/^[A-Z]{3}$/),
    bill_date: optionalDate,
    due_date: optionalDate,
    category_id: z
      .string()
      .nullable()
      .optional()
      .transform((v) => v || null),
    status: z.enum(["unpaid", "paid"]),
    paid_on: optionalDate,
    description: z.string().trim().max(1000).optional().transform((v) => v || null),
    record_expense: z.boolean(),
    payment_method_id: z
      .string()
      .nullable()
      .optional()
      .transform((v) => v || null),
    recurrence: z.enum(["none", "weekly", "monthly", "quarterly", "yearly"]),
    reminders_enabled: z.boolean(),
    reminder_offsets: z.array(z.number().int().min(0).max(60)).max(10),
    reminder_time: z
      .string()
      .optional()
      .transform((v) => (v ? v.slice(0, 5) : null))
      .pipe(z.string().regex(/^\d{2}:\d{2}$/).nullable()),
  })
  .superRefine((v, ctx) => {
    if (v.status === "paid" && !v.paid_on) {
      ctx.addIssue({ code: "custom", path: ["paid_on"], message: "When was it paid?" });
    }
    if (v.record_expense && (v.amount === null || v.amount <= 0)) {
      ctx.addIssue({ code: "custom", path: ["amount"], message: "Enter the amount to record it as an expense" });
    }
    if (v.subtotal !== null && v.amount !== null && v.subtotal > v.amount + 0.01) {
      ctx.addIssue({ code: "custom", path: ["subtotal"], message: "Subtotal is larger than the total" });
    }
  });
export type BillFormValues = z.input<typeof billFormSchema>;
export type BillFormOutput = z.output<typeof billFormSchema>;

export const markPaidSchema = z.object({
  paid_on: isoDate,
  record_expense: z.boolean(),
  amount: moneySchema.optional(),
  payment_method_id: z.string().nullable().optional(),
});

export const BILL_TYPE_LABELS: Record<(typeof BILL_TYPES)[number], string> = {
  electricity: "Electricity",
  internet: "Internet",
  phone: "Phone / mobile",
  rent: "Rent",
  credit_card: "Credit card",
  subscription: "Subscription",
  water: "Water",
  gas: "Gas / LPG",
  insurance: "Insurance",
  loan: "Loan / EMI",
  shopping: "Shopping",
  food: "Food & dining",
  medical: "Medical",
  education: "Education",
  other: "Other bill",
  custom: "Custom reminder",
};
