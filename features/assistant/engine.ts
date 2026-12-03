"use client";

import { parseCommand } from "@/lib/assistant/rule-parser";
import { detectIntentWithLlm } from "@/lib/assistant/llm-intent";
import { TOOL_KIND, validateToolCall, type ToolArgs, type ToolCall } from "@/lib/assistant/tools";
import { getSupabase } from "@/lib/supabase/client";
import { addDays, endOfMonth, formatCurrency, formatDate, startOfMonth, toISODate } from "@/lib/format";
import { createExpense, createIncome, getCategoryBreakdown, getTotals, listCategories } from "@/services/finance";
import { createBill, listUpcomingBills } from "@/services/bills";
import { createReminder } from "@/services/reminders";
import { getSavingsTrend } from "@/services/savings";
import { listDebts } from "@/services/debts";
import { summarizeDebts } from "@/features/debts/lib/summary";
import { createMaterial, youtubeId } from "@/services/library";
import { BILL_TYPE_LABELS } from "@/schemas/bill";
import type { CategoryBreakdownRow, ExpenseCategoryRow, SavingsTrendRow } from "@/types/database";

export type AssistantCard =
  | {
      type: "confirm";
      call: ToolCall;
      title: string;
      fields: Array<{ label: string; value: string }>;
      state: "pending" | "saving" | "done" | "cancelled" | "failed";
      resultText?: string;
    }
  | {
      type: "answer";
      text: string;
      chart?: { kind: "savings"; data: SavingsTrendRow[] } | { kind: "spending"; data: CategoryBreakdownRow[] };
      links?: Array<{ label: string; href: string }>;
    }
  | { type: "navigate"; href: string; label: string }
  | { type: "error"; text: string };

export type Understanding = { call: ToolCall | null; engine: "webllm" | "rules" | "none" };

/**
 * Rules first for confident matches (instant, works offline and without a
 * GPU); WebLLM for everything else; rule result as last resort.
 */
export async function understand(
  text: string,
  options: { useAi: boolean; modelId: string; ensureModel: () => Promise<boolean>; signal?: AbortSignal },
): Promise<Understanding> {
  const rule = parseCommand(text);
  const ruleCall = rule ? validateToolCall(rule.tool, rule.args) : null;
  if (ruleCall && rule && rule.confidence >= 0.85) return { call: ruleCall, engine: "rules" };

  if (options.useAi && (await options.ensureModel())) {
    try {
      const call = await detectIntentWithLlm(text, options.modelId, toISODate(), options.signal);
      if (call) return { call, engine: "webllm" };
    } catch (error) {
      if ((error as Error).name === "AbortError") throw error;
    }
  }
  return ruleCall ? { call: ruleCall, engine: "rules" } : { call: null, engine: "none" };
}

// ------------------------------------------------------------ categories

const SYNONYMS: Array<[RegExp, string]> = [
  [/grocer|vegetable|fruit|supermarket|kirana|milk|காய்கறி|மளிகை/i, "groceries"],
  [/food|lunch|dinner|breakfast|restaurant|swiggy|zomato|coffee|tea|snack|dining|biryani|உணவு/i, "food & dining"],
  [/petrol|diesel|fuel/i, "fuel"],
  [/uber|ola|auto|bus|train|metro|cab|taxi|transport|travel ticket/i, "transport"],
  [/electric|water bill|gas bill|utility|utilities/i, "utilities"],
  [/internet|wifi|broadband|mobile|recharge|phone/i, "internet & phone"],
  [/rent/i, "rent"],
  [/medicine|doctor|hospital|pharmacy|health|medical/i, "health"],
  [/movie|cinema|netflix|game|entertainment|concert/i, "entertainment"],
  [/subscription|spotify|prime|hotstar/i, "subscriptions"],
  [/cloth|shirt|shoe|shopping|amazon|flipkart|dress/i, "shopping"],
  [/school|tuition|course|book|education|fees/i, "education"],
  [/flight|hotel|trip|vacation/i, "travel"],
  [/gift|donation|charity|church|offering/i, "gifts & donations"],
];

export function matchCategory(name: string | null | undefined, categories: ExpenseCategoryRow[]): ExpenseCategoryRow | null {
  if (!name) return null;
  const n = name.toLowerCase().trim();
  const active = categories.filter((c) => !c.archived);
  const direct =
    active.find((c) => c.name.toLowerCase() === n) ??
    active.find((c) => c.name.toLowerCase().startsWith(n) || n.startsWith(c.name.toLowerCase())) ??
    active.find((c) => c.name.toLowerCase().includes(n));
  if (direct) return direct;
  const syn = SYNONYMS.find(([re]) => re.test(n))?.[1];
  return syn ? (active.find((c) => c.name.toLowerCase() === syn) ?? null) : null;
}

function title(s: string | null | undefined): string {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : "";
}

// ----------------------------------------------------------------- plan

const NAV_LABELS: Record<string, string> = {
  overview: "Overview",
  finance: "Finance",
  bills: "Bills & Reminders",
  savings: "Savings Goals",
  debts: "Borrowed & Lent",
  vault: "Private Vault",
  library: "Knowledge Library",
  news: "Daily News",
  "ai-news": "AI News",
  bible: "Bible & Journal",
  assistant: "AI Assistant",
  settings: "Settings",
};

function periodRange(period: ToolArgs<"query_spending">["period"]): { from: string; to: string; label: string } {
  const today = new Date();
  switch (period) {
    case "today":
      return { from: toISODate(today), to: toISODate(today), label: "today" };
    case "this_week": {
      const start = addDays(today, -((today.getDay() + 6) % 7));
      return { from: toISODate(start), to: toISODate(today), label: "this week" };
    }
    case "last_month": {
      const start = startOfMonth(new Date(today.getFullYear(), today.getMonth() - 1, 1));
      return { from: toISODate(start), to: toISODate(endOfMonth(start)), label: "last month" };
    }
    case "this_year":
      return { from: `${today.getFullYear()}-01-01`, to: toISODate(today), label: "this year" };
    default:
      return { from: toISODate(startOfMonth(today)), to: toISODate(today), label: "this month" };
  }
}

/** Turns a validated tool call into a card: confirmation (mutations), answer (queries) or navigation. */
export async function plan(call: ToolCall, currency: string): Promise<AssistantCard> {
  const supabase = getSupabase();
  switch (call.tool) {
    case "add_expense": {
      const a = call.args;
      const category = matchCategory(a.category ?? a.description, await listCategories(supabase, "expense"));
      return {
        type: "confirm",
        call,
        title: "Add expense",
        state: "pending",
        fields: [
          { label: "Amount", value: formatCurrency(a.amount, currency) },
          { label: "Category", value: category?.name ?? (a.category ? `${title(a.category)} (no matching category)` : "Uncategorised") },
          ...(a.merchant ? [{ label: "Merchant", value: a.merchant }] : []),
          { label: "Date", value: formatDate(a.date ?? toISODate()) },
        ],
      };
    }
    case "add_income":
      return {
        type: "confirm",
        call,
        title: "Add income",
        state: "pending",
        fields: [
          { label: "Amount", value: formatCurrency(call.args.amount, currency) },
          { label: "Source", value: call.args.source ?? "Income" },
          { label: "Date", value: formatDate(call.args.date ?? toISODate()) },
        ],
      };
    case "create_reminder": {
      const a = call.args;
      if (!a.due_date) return { type: "error", text: "When should I remind you? Try “… on December 10” or “… tomorrow at 9am”." };
      return {
        type: "confirm",
        call,
        title: a.bill_type ? `${BILL_TYPE_LABELS[a.bill_type]} reminder` : "Reminder",
        state: "pending",
        fields: [
          { label: "Title", value: a.title },
          { label: a.bill_type ? "Due" : "When", value: `${formatDate(a.due_date)}${a.time ? ` at ${a.time}` : ""}` },
          ...(a.amount ? [{ label: "Amount", value: formatCurrency(a.amount, currency) }] : []),
          ...(a.bill_type ? [{ label: "Notify", value: "On the due date, 1 and 3 days before" }] : []),
        ],
      };
    }
    case "save_study_link":
      return {
        type: "confirm",
        call,
        title: "Save to Knowledge Library",
        state: "pending",
        fields: [{ label: "Link", value: call.args.url ?? "Paste the link in the next step" }],
      };
    case "create_private_note":
      return {
        type: "confirm",
        call,
        title: "Create a private note",
        state: "pending",
        fields: [
          { label: "Title", value: call.args.title ?? "Untitled" },
          { label: "Where", value: "Private Vault (unlock required — encrypted on this device)" },
        ],
      };
    case "query_spending": {
      const range = periodRange(call.args.period);
      const [totals, breakdown] = await Promise.all([getTotals(supabase, range.from, range.to), getCategoryBreakdown(supabase, range.from, range.to)]);
      const cat = call.args.category ? breakdown.find((b) => b.name.toLowerCase().includes(call.args.category!.toLowerCase())) : null;
      if (call.args.category) {
        return {
          type: "answer",
          text: cat
            ? `You spent ${formatCurrency(cat.total, currency)} on ${cat.name} ${range.label} across ${cat.entries} transaction${cat.entries === 1 ? "" : "s"}.`
            : `I couldn't find spending on “${call.args.category}” ${range.label}. Total spending was ${formatCurrency(totals.expenses, currency)}.`,
          links: [{ label: "Open Finance", href: "/finance" }],
        };
      }
      const top = breakdown.slice(0, 3).map((b) => `${b.name} ${formatCurrency(b.total, currency, { compact: true })}`).join(", ");
      return {
        type: "answer",
        text:
          totals.expenses > 0
            ? `You spent ${formatCurrency(totals.expenses, currency)} ${range.label}${top ? ` — mostly ${top}` : ""}. Income ${range.label}: ${formatCurrency(totals.income, currency)}.`
            : `No expenses recorded ${range.label} yet.`,
        chart: breakdown.length ? { kind: "spending", data: breakdown } : undefined,
        links: [{ label: "See reports", href: "/finance?tab=reports" }],
      };
    }
    case "query_savings": {
      const trend = await getSavingsTrend(supabase, call.args.months);
      const added = trend.reduce((s, r) => s + r.contributed, 0);
      const total = trend.at(-1)?.cumulative ?? 0;
      return {
        type: "answer",
        text: `Over the last ${call.args.months} month${call.args.months === 1 ? "" : "s"} you added ${formatCurrency(added, currency)} to your goals. Total saved: ${formatCurrency(total, currency)}.`,
        chart: { kind: "savings", data: trend },
        links: [{ label: "Savings goals", href: "/savings" }],
      };
    }
    case "query_bills": {
      const bills = await listUpcomingBills(supabase, 5);
      return {
        type: "answer",
        text: bills.length
          ? `Upcoming: ${bills.map((b) => `${b.title} (${b.due_date ? formatDate(b.due_date, { day: "numeric", month: "short" }) : "no date"}${b.amount ? `, ${formatCurrency(b.amount, b.currency)}` : ""})`).join("; ")}.`
          : "You have no unpaid bills with a due date. 🎉",
        links: [{ label: "Bills & Reminders", href: "/bills" }],
      };
    }
    case "query_debts": {
      const debts = await listDebts(supabase, false);
      const { borrowed, lent } = summarizeDebts(debts);
      const fmt = (n: number) => formatCurrency(n, currency);
      const top = debts
        .filter((d) => d.direction === "borrowed")
        .sort((a, b) => b.outstanding - a.outstanding)
        .slice(0, 3)
        .map((d) => `${d.counterparty} ${formatCurrency(d.outstanding, d.currency, { compact: true })}`)
        .join(", ");
      const parts = [
        borrowed.outstanding > 0
          ? `You owe ${fmt(borrowed.outstanding)} across ${borrowed.count} record${borrowed.count === 1 ? "" : "s"}${top ? ` (${top})` : ""}.`
          : "You don't owe anyone right now. 🎉",
        borrowed.overdue > 0 && `${fmt(borrowed.overdue)} of it is overdue.`,
        borrowed.next?.due_date && `Next due: ${borrowed.next.counterparty} on ${formatDate(borrowed.next.due_date, { day: "numeric", month: "short" })}.`,
        lent.outstanding > 0 && `Others owe you ${fmt(lent.outstanding)}.`,
      ];
      return {
        type: "answer",
        text: parts.filter(Boolean).join(" "),
        links: [{ label: "Borrowed & Lent", href: "/debts" }],
      };
    }
    case "show_ai_news":
      return { type: "navigate", href: "/ai-news", label: "Opening today's AI news" };
    case "show_news":
      return { type: "navigate", href: call.args.category ? `/news?category=${call.args.category}` : "/news", label: "Opening today's headlines" };
    case "navigate":
      return { type: "navigate", href: `/${call.args.section}`, label: `Opening ${NAV_LABELS[call.args.section]}` };
    case "chat":
      return { type: "answer", text: call.args.reply };
  }
}

export type ExecuteOutcome =
  | { kind: "done"; text: string; refresh: Array<"finance" | "bills" | "library"> }
  | { kind: "open-dialog"; dialog: "study-material"; defaults: { url?: string; title?: string } }
  | { kind: "navigate"; href: string; text: string };

/** Executes a confirmed mutation. Arguments are re-validated right before writing. */
export async function execute(call: ToolCall, ctx: { userId: string; currency: string }): Promise<ExecuteOutcome> {
  const valid = validateToolCall(call.tool, call.args);
  if (!valid || TOOL_KIND[valid.tool] !== "mutation") throw new Error("That action is no longer valid.");
  const supabase = getSupabase();

  switch (valid.tool) {
    case "add_expense": {
      const a = valid.args;
      const category = matchCategory(a.category ?? a.description, await listCategories(supabase, "expense"));
      await createExpense(supabase, {
        user_id: ctx.userId,
        amount: a.amount,
        currency: ctx.currency,
        category_id: category?.id ?? null,
        merchant: a.merchant ?? null,
        description: a.description ? title(a.description) : null,
        spent_on: a.date ?? toISODate(),
        origin: "voice",
      });
      return { kind: "done", text: `Added ${formatCurrency(a.amount, ctx.currency)} expense${category ? ` under ${category.name}` : ""}.`, refresh: ["finance"] };
    }
    case "add_income": {
      const a = valid.args;
      const categories = await listCategories(supabase, "income");
      const category = matchCategory(a.source, categories);
      await createIncome(supabase, {
        user_id: ctx.userId,
        amount: a.amount,
        currency: ctx.currency,
        source: a.source ?? "Income",
        category_id: category?.id ?? null,
        received_on: a.date ?? toISODate(),
        origin: "voice",
      });
      return { kind: "done", text: `Added ${formatCurrency(a.amount, ctx.currency)} income.`, refresh: ["finance"] };
    }
    case "create_reminder": {
      const a = valid.args;
      if (!a.due_date) throw new Error("A date is required.");
      if (a.bill_type) {
        await createBill(supabase, {
          user_id: ctx.userId,
          title: a.title,
          bill_type: a.bill_type,
          amount: a.amount ?? null,
          currency: ctx.currency,
          due_date: a.due_date,
          reminders_enabled: true,
          reminder_offsets: [0, 1, 3],
          reminder_time: a.time ?? null,
        });
      } else {
        const at = new Date(`${a.due_date}T${a.time ?? "09:00"}:00`);
        await createReminder(supabase, { user_id: ctx.userId, kind: "standalone", title: a.title, remind_at: at.toISOString() });
      }
      return { kind: "done", text: `Reminder set for ${formatDate(a.due_date)}${a.time ? ` at ${a.time}` : ""}.`, refresh: ["bills"] };
    }
    case "save_study_link": {
      const a = valid.args;
      if (!a.url) return { kind: "open-dialog", dialog: "study-material", defaults: {} };
      const yt = youtubeId(a.url);
      let host = "Link";
      try {
        host = new URL(a.url).hostname.replace(/^www\./, "");
      } catch {
        /* validated above */
      }
      await createMaterial(supabase, {
        user_id: ctx.userId,
        material_type: yt ? "youtube" : "url",
        title: a.title ?? (yt ? "YouTube video" : host),
        url: a.url,
        youtube_id: yt,
      });
      return { kind: "done", text: "Saved to your Knowledge Library.", refresh: ["library"] };
    }
    case "create_private_note": {
      const params = new URLSearchParams({ action: "new-note" });
      if (valid.args.title) params.set("title", valid.args.title);
      return { kind: "navigate", href: `/vault?${params.toString()}`, text: "Opening your vault to write the note." };
    }
    default:
      throw new Error("Unsupported action.");
  }
}
