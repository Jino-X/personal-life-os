/**
 * Rule-based intent detection — the assistant's fallback when WebGPU/WebLLM
 * is unavailable (and a fast path for common phrasings). Produces the same
 * { tool, args } shape the LLM does; the result is still validated against
 * the tool's Zod schema before anything happens.
 */
import { parseNaturalDate, parseTime, wordToNumber } from "./dates.ts";

export type ParsedIntent = { tool: string; args: Record<string, unknown>; confidence: number };

const AMOUNT = String.raw`(?:₹|rs\.?|inr)?\s*(\d[\d,]*(?:\.\d{1,2})?)\s*(?:k\b|thousand)?\s*(?:rupees?|rs\.?|bucks|inr|ரூபாய்)?`;

function amountFrom(text: string): number | null {
  const m = new RegExp(AMOUNT, "i").exec(text);
  if (!m) return null;
  let value = Number.parseFloat(m[1].replace(/,/g, ""));
  if (/\d\s*(?:k\b|thousand)/i.test(m[0])) value *= 1000;
  return Number.isFinite(value) && value > 0 ? value : null;
}

function cleanPhrase(s: string | undefined): string | undefined {
  const v = s
    ?.replace(/\b(today|yesterday|tomorrow|this morning|tonight|last night|on \w+day|on [a-z]+ \d{1,2}(st|nd|rd|th)?|\d+ days ago)\b/gi, "")
    .replace(/[.?!]+$/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
  return v || undefined;
}

const SECTIONS: Record<string, string> = {
  dashboard: "overview", overview: "overview", home: "overview",
  finance: "finance", transactions: "finance", expenses: "finance", budget: "finance", budgets: "finance",
  bills: "bills", reminders: "bills", savings: "savings", goals: "savings",
  debts: "debts", loans: "debts", borrowed: "debts", lent: "debts",
  vault: "vault", library: "library", "study materials": "library",
  news: "news", headlines: "news", "ai news": "ai-news",
  bible: "bible", journal: "bible", prayer: "bible", settings: "settings",
};

const BILL_WORDS: Array<[RegExp, string]> = [
  [/electricity|eb bill|power bill|மின்/i, "electricity"],
  [/internet|broadband|wifi|wi-fi|fiber/i, "internet"],
  [/phone|mobile|postpaid|recharge/i, "phone"],
  [/\brent\b|வாடகை/i, "rent"],
  [/credit card/i, "credit_card"],
  [/subscription|netflix|spotify|prime|hotstar|renewal/i, "subscription"],
  [/insurance|premium/i, "insurance"],
  [/\bemi\b|loan/i, "loan"],
  [/water/i, "water"],
  [/\bgas\b|lpg|cylinder/i, "gas"],
];

export function parseCommand(input: string, now = new Date()): ParsedIntent | null {
  const text = input.trim().replace(/\s+/g, " ");
  const t = text.toLowerCase();
  if (!t) return null;

  // --- reminders -----------------------------------------------------------
  const remind = /\b(?:remind me|set a reminder|reminder)\s+(?:to\s+|about\s+|for\s+)?(.+)/i.exec(text) ?? /நினைவூட்டு\s*(.+)?/.exec(text);
  if (remind) {
    const body = remind[1] ?? text;
    const due = parseNaturalDate(body, "future", now);
    const time = parseTime(body);
    const billType = BILL_WORDS.find(([re]) => re.test(body))?.[1];
    const title = cleanPhrase(
      body
        .replace(/\b(on|by|before)\s+(the\s+)?(\d{1,2}(st|nd|rd|th)?\s+)?(of\s+)?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?(\s+\d{1,2}(st|nd|rd|th)?)?(,?\s*\d{4})?/gi, "")
        .replace(/\bat\s+\d{1,2}(:\d{2})?\s*(am|pm)?/gi, "")
        .replace(/\b(on|by)\s+\d{1,2}[/.-]\d{1,2}([/.-]\d{2,4})?/gi, ""),
    );
    return {
      tool: "create_reminder",
      args: {
        title: title ? title.charAt(0).toUpperCase() + title.slice(1) : "Reminder",
        due_date: due,
        time,
        bill_type: billType ?? null,
        amount: /₹|\brs\.?\s*\d|rupees?|\binr\b|ரூபாய்/i.test(body) ? amountFrom(body) : null,
      },
      confidence: due ? 0.85 : 0.6,
    };
  }

  // --- queries -------------------------------------------------------------
  if (/how much (did|have) i (spend|spent)|what did i spend|my spending|spent (this|last)|எவ்வளவு செலவு/.test(t)) {
    const period = /last month/.test(t) ? "last_month" : /this week|past week/.test(t) ? "this_week" : /today/.test(t) ? "today" : /this year|year/.test(t) ? "this_year" : "this_month";
    const cat = /\bon\s+([a-z &]+?)(?:\s+(this|last|today)|\?|$)/.exec(t)?.[1];
    return { tool: "query_spending", args: { period, category: cat && !/this|last/.test(cat) ? cat.trim() : null }, confidence: 0.9 };
  }
  if (/savings?|saved|சேமிப்பு/.test(t) && /(show|how much|what|last|my)/.test(t)) {
    const m = /last\s+(\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s+months?/.exec(t);
    return { tool: "query_savings", args: { months: m ? (wordToNumber(m[1]) ?? 3) : /year/.test(t) ? 12 : 3 }, confidence: 0.85 };
  }
  if (/(what|which|any)\s+bills?\s+(are\s+)?(due|pending|upcoming)|upcoming bills|bills due/.test(t)) {
    return { tool: "query_bills", args: {}, confidence: 0.9 };
  }
  // No amount: "I paid 5000 for my loan" is an expense, not a question.
  if (
    !amountFrom(text) &&
    /\b(how much|what) do i owe\b|\bwho (do i owe|owes me)\b|\bowed to me\b|\b(how much|what) (have|did) i (borrow(ed)?|lend|lent)\b|\b(my|show|total)\s+(debts?|loans?|borrowings?|borrowed (money|amount))\b|கடன்/.test(t)
  ) {
    return { tool: "query_debts", args: {}, confidence: 0.9 };
  }

  // --- money in / out --------------------------------------------------------
  const amount = amountFrom(text);
  const isIncome = /\b(income|salary|received|got paid|earned|credited)\b|வருமானம்|சம்பளம்/.test(t) && !/\bspent|paid for\b/.test(t);
  if (amount && isIncome) {
    const source = /\b(salary|freelance|bonus|interest|rent(?:al)?|refund|gift|business|dividend)\b/.exec(t)?.[1];
    return {
      tool: "add_income",
      args: {
        amount,
        source: source ? source.charAt(0).toUpperCase() + source.slice(1) : "Income",
        date: parseNaturalDate(text, "past", now),
      },
      confidence: 0.85,
    };
  }
  if (amount && /\b(spent|spend|paid|pay|bought|buy|expense|cost)\b|செலவு/.test(t)) {
    const forWhat = /\b(?:on|for)\s+(.+?)(?:\s+(?:at|from)\s+(.+?))?(?:\s+(?:today|yesterday|tomorrow|this|last|on\s+\w+day)\b.*)?$/i.exec(text);
    const atPlace = /\b(?:at|from)\s+([a-z0-9 '&.-]+?)(?:\s+(?:today|yesterday|for|on)\b|$)/i.exec(text);
    return {
      tool: "add_expense",
      args: {
        amount,
        category: cleanPhrase(forWhat?.[1])?.replace(/\b(my|the|some)\b/gi, "").trim() ?? null,
        merchant: cleanPhrase(atPlace?.[1] ?? forWhat?.[2]) ?? null,
        description: cleanPhrase(forWhat?.[1]) ?? null,
        date: parseNaturalDate(text, "past", now),
      },
      confidence: forWhat ? 0.9 : 0.7,
    };
  }

  // --- library / vault -------------------------------------------------------------
  const url = /(https?:\/\/\S+)/i.exec(text)?.[1];
  if (/save (this |that |the )?(link|url|article|video)|add (this |the )?(link|url) to (my )?(study|library)|study materials?/.test(t) || (url && /save|add|keep/.test(t))) {
    return { tool: "save_study_link", args: { url: url ?? null, title: null }, confidence: 0.8 };
  }
  if (/(create|new|make|add|write) (a |an )?(private|secure|secret) note|private note|secure note/.test(t)) {
    const about = /(?:about|titled|called|for)\s+(.+)$/i.exec(text)?.[1];
    return { tool: "create_private_note", args: { title: cleanPhrase(about) ?? null }, confidence: 0.85 };
  }

  // --- navigation --------------------------------------------------------------
  if (/\b(ai|artificial intelligence|a\.i\.)\s+news\b|ஏஐ செய்தி/.test(t)) return { tool: "show_ai_news", args: {}, confidence: 0.95 };
  if (/\b(news|headlines)\b|செய்திகள்/.test(t)) {
    const word = /\b(india|world|technology|tech|business|science)\b/.exec(t)?.[1] ?? null;
    return { tool: "show_news", args: { category: word === "tech" ? "technology" : word }, confidence: 0.85 };
  }
  if (/\b(verse|bible|prayer|devotional)\b|வசனம்|வேதாகமம்/.test(t)) return { tool: "navigate", args: { section: "bible" }, confidence: 0.8 };
  const nav = /\b(open|go to|show|take me to)\s+(?:my\s+|the\s+)?([a-z ]+)/.exec(t);
  if (nav) {
    const key = Object.keys(SECTIONS).find((k) => nav[2].trim().startsWith(k));
    if (key) return { tool: "navigate", args: { section: SECTIONS[key] }, confidence: 0.8 };
  }
  return null;
}
