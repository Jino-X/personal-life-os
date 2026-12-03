"use client";

import { generateJson } from "@/lib/ai/webllm";
import { BILL_TYPES } from "@/types/database";
import { NEWS_CATEGORIES, PERIODS, SECTIONS, TOOL_SCHEMAS, validateToolCall, type ToolCall, type ToolName } from "@/lib/assistant/tools";

/**
 * WebLLM intent detection. Small models are far more reliable with a flat
 * schema than with nested per-tool argument objects, so the model fills a
 * single object and we map it onto the chosen tool's arguments, then validate.
 */
const TOOLS = Object.keys(TOOL_SCHEMAS) as ToolName[];

const INTENT_SCHEMA = {
  type: "object",
  properties: {
    tool: { type: "string", enum: TOOLS },
    amount: { type: ["number", "null"] },
    category: { type: ["string", "null"] },
    merchant: { type: ["string", "null"] },
    description: { type: ["string", "null"] },
    source: { type: ["string", "null"] },
    date: { type: ["string", "null"] },
    title: { type: ["string", "null"] },
    due_date: { type: ["string", "null"] },
    time: { type: ["string", "null"] },
    bill_type: { type: ["string", "null"], enum: [...BILL_TYPES, null] },
    period: { type: ["string", "null"], enum: [...PERIODS, null] },
    months: { type: ["integer", "null"] },
    url: { type: ["string", "null"] },
    section: { type: ["string", "null"], enum: [...SECTIONS, null] },
    news_category: { type: ["string", "null"], enum: [...NEWS_CATEGORIES, null] },
    reply: { type: ["string", "null"] },
  },
  required: ["tool"],
};

function systemPrompt(today: string): string {
  return `You are the command parser for a private personal-finance and life app. Today is ${today}. Currency is Indian rupees unless stated.
Pick exactly one tool and fill only the fields it needs (others null). Never invent amounts or dates that the user didn't say; use null.
Tools:
- add_expense: amount, category (e.g. Groceries, Food & Dining, Transport, Fuel, Shopping, Utilities, Health, Entertainment), merchant, description, date (YYYY-MM-DD; "today" = ${today})
- add_income: amount, source (Salary, Freelance, …), date
- create_reminder: title, due_date (YYYY-MM-DD, future), time (HH:MM 24h), bill_type, amount
- query_spending: period (today|this_week|this_month|last_month|this_year), category
- query_savings: months
- query_bills: (no fields) — which bills are due
- query_debts: (no fields) — how much I owe, who owes me, money borrowed or lent
- save_study_link: url, title
- create_private_note: title
- show_ai_news / show_news: news_category
- navigate: section
- chat: reply — only for greetings or questions about what you can do; answer briefly.
Examples:
"I spent 450 rupees on groceries today" → {"tool":"add_expense","amount":450,"category":"Groceries","date":"${today}"}
"Remind me to pay my electricity bill on December 10" → {"tool":"create_reminder","title":"Pay electricity bill","due_date":"<next Dec 10>","bill_type":"electricity"}
"Show my savings for the last three months" → {"tool":"query_savings","months":3}`;
}

function pick<T>(value: T | null | undefined): T | null {
  return value === undefined || value === "" ? null : (value as T | null);
}

/** Maps the flat model output onto a tool call and validates it. */
export function toToolCall(raw: unknown): ToolCall | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const tool = r.tool as ToolName;
  const argsByTool: Record<ToolName, Record<string, unknown>> = {
    add_expense: { amount: r.amount, category: pick(r.category), merchant: pick(r.merchant), description: pick(r.description), date: pick(r.date) },
    add_income: { amount: r.amount, source: pick(r.source), date: pick(r.date) },
    create_reminder: { title: r.title ?? r.description, due_date: pick(r.due_date) ?? pick(r.date), time: pick(r.time), bill_type: pick(r.bill_type), amount: pick(r.amount) },
    query_spending: { period: r.period ?? "this_month", category: pick(r.category) },
    query_savings: { months: r.months ?? 3 },
    query_bills: {},
    query_debts: {},
    save_study_link: { url: pick(r.url), title: pick(r.title) },
    create_private_note: { title: pick(r.title) },
    show_ai_news: {},
    show_news: { category: pick(r.news_category) },
    navigate: { section: r.section },
    chat: { reply: r.reply },
  };
  return validateToolCall(tool, argsByTool[tool]);
}

export async function detectIntentWithLlm(text: string, modelId: string, today: string, signal?: AbortSignal): Promise<ToolCall | null> {
  const raw = await generateJson({
    modelId,
    system: systemPrompt(today),
    user: text.slice(0, 500),
    schema: INTENT_SCHEMA,
    maxTokens: 160,
    signal,
  });
  return toToolCall(raw);
}
