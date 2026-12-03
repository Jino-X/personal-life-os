import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dueState, dueText, monthlyInterest, principalRepaid, repaidPercent, summarizeDebts, totalAmount } from "@/features/debts/lib/summary";
import { debtEntrySchema, debtSchema } from "@/schemas/debt";
import { parseCommand } from "@/lib/assistant/rule-parser";
import { toToolCall } from "@/lib/assistant/llm-intent";
import { validateToolCall } from "@/lib/assistant/tools";
import type { DebtRow } from "@/types/database";

function debt(overrides: Partial<DebtRow> = {}): DebtRow {
  return {
    id: crypto.randomUUID(),
    user_id: "u",
    direction: "borrowed",
    counterparty: "Ravi",
    debt_type: "personal",
    principal: 10000,
    currency: "INR",
    interest_rate: null,
    interest_period: "month",
    installment_amount: null,
    started_on: "2026-10-01",
    due_date: null,
    reminders_enabled: true,
    reminder_offsets: [0, 3],
    notes: null,
    status: "active",
    settled_on: null,
    additional_amount: 0,
    repaid_amount: 0,
    interest_paid: 0,
    outstanding: 10000,
    created_at: "2026-10-01T00:00:00Z",
    updated_at: "2026-10-01T00:00:00Z",
    ...overrides,
  };
}

describe("debt balances", () => {
  it("separates principal repaid from interest", () => {
    // Borrowed 10,000 + 1,000 more; paid 3,000 of which 200 was interest.
    const d = debt({ additional_amount: 1000, repaid_amount: 3000, interest_paid: 200, outstanding: 8200 });
    expect(totalAmount(d)).toBe(11000);
    expect(principalRepaid(d)).toBe(2800);
    expect(repaidPercent(d)).toBeCloseTo(25.45, 1);
  });

  it("clamps the repaid percentage", () => {
    expect(repaidPercent(debt({ repaid_amount: 12000, outstanding: -2000 }))).toBe(100);
  });

  it("estimates monthly interest on what is outstanding", () => {
    expect(monthlyInterest(debt({ interest_rate: 2, interest_period: "month" }))).toBe(200);
    expect(monthlyInterest(debt({ interest_rate: 12, interest_period: "year", outstanding: 50000 }))).toBe(500);
    expect(monthlyInterest(debt({ interest_rate: null }))).toBeNull();
    expect(monthlyInterest(debt({ interest_rate: 2, outstanding: 0 }))).toBeNull();
  });
});

describe("due dates and summary", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 3, 10, 0));
  });
  afterEach(() => vi.useRealTimers());

  it("labels due states", () => {
    expect(dueState(debt({ due_date: "2026-12-01" }))).toEqual({ tone: "overdue", days: -2 });
    expect(dueText(debt({ due_date: "2026-12-01" }))).toBe("Overdue by 2 days");
    expect(dueText(debt({ due_date: "2026-12-03" }))).toBe("Due today");
    expect(dueText(debt({ due_date: "2026-12-04" }))).toBe("Due tomorrow");
    expect(dueState(debt({ due_date: "2026-12-08" })).tone).toBe("soon");
    expect(dueState(debt({ due_date: "2027-01-20" })).tone).toBe("later");
    expect(dueText(debt())).toBe("No due date");
    expect(dueState(debt({ status: "settled", outstanding: 0, due_date: "2026-11-01" })).tone).toBe("settled");
  });

  it("summarises what you owe and what you are owed", () => {
    const s = summarizeDebts([
      debt({ counterparty: "A", outstanding: 5000, due_date: "2026-11-30" }),
      debt({ counterparty: "B", outstanding: 3000, due_date: "2026-12-20", interest_rate: 2 }),
      debt({ counterparty: "C", outstanding: 2000, due_date: "2026-12-10" }),
      debt({ counterparty: "D", outstanding: 9000, due_date: "2027-03-01" }),
      debt({ counterparty: "E", outstanding: 0, status: "settled" }),
      debt({ counterparty: "F", direction: "lent", outstanding: 1500, due_date: "2026-12-01" }),
    ]);
    expect(s.borrowed).toMatchObject({ outstanding: 19000, count: 4, overdue: 5000, overdueCount: 1, dueSoon: 5000, dueSoonCount: 2, interestPerMonth: 60 });
    expect(s.borrowed.next?.counterparty).toBe("C");
    expect(s.lent).toMatchObject({ outstanding: 1500, count: 1, overdue: 1500, next: null });
  });
});

describe("debt schemas", () => {
  const base = {
    direction: "borrowed",
    counterparty: " Ravi ",
    debt_type: "personal",
    principal: "₹25,000",
    started_on: "2026-12-01",
    due_date: "",
    interest_rate: "",
    interest_period: "month",
    installment_amount: "",
    reminders_enabled: true,
    reminder_offsets: [0, 3],
    notes: "",
  } as const;

  it("parses a new record", () => {
    expect(debtSchema.parse(base)).toMatchObject({
      counterparty: "Ravi",
      principal: 25000,
      due_date: null,
      interest_rate: null,
      installment_amount: null,
      notes: null,
    });
    expect(debtSchema.parse({ ...base, interest_rate: "1.5%", installment_amount: "2,000" })).toMatchObject({
      interest_rate: 1.5,
      installment_amount: 2000,
    });
  });

  it("rejects bad input", () => {
    expect(debtSchema.safeParse({ ...base, counterparty: " " }).success).toBe(false);
    expect(debtSchema.safeParse({ ...base, principal: "0" }).success).toBe(false);
    expect(debtSchema.safeParse({ ...base, interest_rate: "120" }).success).toBe(false);
    expect(debtSchema.safeParse({ ...base, due_date: "2026-11-01" }).success).toBe(false);
  });

  it("checks that interest fits inside the payment", () => {
    const entry = { entry_type: "repayment", amount: "3000", interest_amount: "200", entry_on: "2026-12-03", note: "", record_expense: true, payment_method_id: null } as const;
    expect(debtEntrySchema.parse(entry)).toMatchObject({ amount: 3000, interest_amount: 200, note: null });
    expect(debtEntrySchema.safeParse({ ...entry, interest_amount: "3500" }).success).toBe(false);
    expect(debtEntrySchema.parse({ ...entry, interest_amount: "" }).interest_amount).toBeNull();
  });
});

describe("assistant", () => {
  it.each(["How much do I owe?", "Who owes me money?", "Show my loans", "How much have I borrowed", "என் கடன் எவ்வளவு?"])(
    "“%s” → query_debts",
    (text) => {
      const parsed = parseCommand(text);
      expect(parsed?.tool).toBe("query_debts");
      expect(validateToolCall(parsed!.tool, parsed!.args)).not.toBeNull();
    },
  );

  it("keeps loan payments with an amount as expenses", () => {
    expect(parseCommand("I paid 5000 rupees for my loan EMI")?.tool).toBe("add_expense");
  });

  it("navigates to the page and maps LLM output", () => {
    expect(parseCommand("Open debts")?.args).toEqual({ section: "debts" });
    expect(toToolCall({ tool: "query_debts" })).toEqual({ tool: "query_debts", args: {} });
  });
});
