import { z } from "zod";
import { BILL_TYPES } from "@/types/database";

/**
 * The assistant's tool registry. Every action — whether proposed by WebLLM
 * or by the rule parser — must parse against its Zod schema before it can be
 * shown. Mutations are never executed without an explicit user confirmation.
 */

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const money = z.number().positive().max(99_999_999_999);
const optionalText = (max: number) => z.string().trim().min(1).max(max).nullable().optional();

export const SECTIONS = ["overview", "finance", "bills", "savings", "debts", "vault", "library", "news", "ai-news", "bible", "assistant", "settings"] as const;
export const NEWS_CATEGORIES = ["india", "world", "technology", "business", "science"] as const;
export const PERIODS = ["today", "this_week", "this_month", "last_month", "this_year"] as const;

export const TOOL_SCHEMAS = {
  add_expense: z.object({
    amount: money,
    category: optionalText(60),
    merchant: optionalText(120),
    description: optionalText(200),
    date: isoDate.nullable().optional(),
  }),
  add_income: z.object({
    amount: money,
    source: optionalText(120),
    date: isoDate.nullable().optional(),
  }),
  create_reminder: z.object({
    title: z.string().trim().min(1).max(160),
    due_date: isoDate.nullable(),
    time: z.string().regex(/^\d{2}:\d{2}$/).nullable().optional(),
    bill_type: z.enum(BILL_TYPES).nullable().optional(),
    amount: money.nullable().optional(),
  }),
  query_spending: z.object({ period: z.enum(PERIODS), category: optionalText(60) }),
  query_savings: z.object({ months: z.number().int().min(1).max(24) }),
  query_bills: z.object({}),
  query_debts: z.object({}),
  save_study_link: z.object({
    url: z.string().url().regex(/^https?:\/\//i).max(2048).nullable(),
    title: optionalText(300),
  }),
  create_private_note: z.object({ title: optionalText(200) }),
  show_ai_news: z.object({}),
  show_news: z.object({ category: z.enum(NEWS_CATEGORIES).nullable().optional() }),
  navigate: z.object({ section: z.enum(SECTIONS) }),
  chat: z.object({ reply: z.string().trim().min(1).max(800) }),
} as const;

export type ToolName = keyof typeof TOOL_SCHEMAS;
export type ToolArgs<T extends ToolName> = z.infer<(typeof TOOL_SCHEMAS)[T]>;
export type ToolCall = { [K in ToolName]: { tool: K; args: ToolArgs<K> } }[ToolName];

export const TOOL_KIND: Record<ToolName, "mutation" | "query" | "navigation" | "chat"> = {
  add_expense: "mutation",
  add_income: "mutation",
  create_reminder: "mutation",
  save_study_link: "mutation",
  create_private_note: "mutation",
  query_spending: "query",
  query_savings: "query",
  query_bills: "query",
  query_debts: "query",
  show_ai_news: "navigation",
  show_news: "navigation",
  navigate: "navigation",
  chat: "chat",
};

export function isToolName(name: unknown): name is ToolName {
  return typeof name === "string" && name in TOOL_SCHEMAS;
}

/** Validates a proposed call. Returns null if the tool is unknown or args are invalid. */
export function validateToolCall(tool: unknown, args: unknown): ToolCall | null {
  if (!isToolName(tool)) return null;
  const parsed = TOOL_SCHEMAS[tool].safeParse(args ?? {});
  return parsed.success ? ({ tool, args: parsed.data } as ToolCall) : null;
}
