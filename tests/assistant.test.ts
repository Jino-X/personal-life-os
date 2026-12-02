import { describe, expect, it } from "vitest";
import { parseNaturalDate, parseTime } from "@/lib/assistant/dates";
import { parseCommand } from "@/lib/assistant/rule-parser";
import { validateToolCall } from "@/lib/assistant/tools";
import { toToolCall } from "@/lib/assistant/llm-intent";

const NOW = new Date(2026, 11, 2, 10, 0);

describe("rule parser", () => {
  it.each([
    ["I spent 450 rupees on groceries today", "add_expense"],
    ["Add 5000 rupees as income", "add_income"],
    ["Remind me to pay my electricity bill on December 10", "create_reminder"],
    ["How much did I spend this month?", "query_spending"],
    ["Show my savings for the last three months", "query_savings"],
    ["Save this link in my study materials", "save_study_link"],
    ["Create a private note", "create_private_note"],
    ["Show today's AI news", "show_ai_news"],
  ])("“%s” → %s and validates", (text, tool) => {
    const parsed = parseCommand(text, NOW);
    expect(parsed?.tool).toBe(tool);
    expect(validateToolCall(parsed!.tool, parsed!.args)).not.toBeNull();
  });

  it("extracts expense details", () => {
    expect(parseCommand("I spent 450 rupees on groceries today", NOW)?.args).toMatchObject({ amount: 450, category: "groceries", date: "2026-12-02" });
  });

  it("schedules reminders in the future with a bill type", () => {
    expect(parseCommand("Remind me to pay my electricity bill on December 10", NOW)?.args).toMatchObject({
      due_date: "2026-12-10",
      bill_type: "electricity",
      amount: null,
    });
  });
});

describe("dates", () => {
  it("rolls month/day forward for reminders and backward for expenses", () => {
    expect(parseNaturalDate("on March 3", "future", NOW)).toBe("2027-03-03");
    expect(parseNaturalDate("on December 25", "past", NOW)).toBe("2025-12-25");
    expect(parseNaturalDate("tomorrow", "future", NOW)).toBe("2026-12-03");
    expect(parseNaturalDate("நேற்று", "past", NOW)).toBe("2026-12-01");
  });
  it("parses times", () => {
    expect(parseTime("at 5pm")).toBe("17:00");
    expect(parseTime("at 9:30 am")).toBe("09:30");
  });
});

describe("tool validation", () => {
  it("rejects unknown tools and invalid arguments", () => {
    expect(validateToolCall("drop_tables", {})).toBeNull();
    expect(validateToolCall("add_expense", { amount: -5 })).toBeNull();
    expect(validateToolCall("save_study_link", { url: "javascript:alert(1)" })).toBeNull();
    expect(validateToolCall("navigate", { section: "admin" })).toBeNull();
  });
  it("maps flat LLM output onto tool arguments", () => {
    expect(toToolCall({ tool: "add_expense", amount: 120, category: "Fuel", date: "2026-12-01" })).toEqual({
      tool: "add_expense",
      args: { amount: 120, category: "Fuel", merchant: null, description: null, date: "2026-12-01" },
    });
    expect(toToolCall({ tool: "add_expense", amount: "lots" })).toBeNull();
  });
});
