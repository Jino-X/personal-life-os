/**
 * Rule-based bill/receipt parser tuned for Indian invoices, utility bills and
 * retail receipts. It is the fallback when WebGPU/WebLLM is unavailable and a
 * cross-check for the LLM output. Pure functions, no dependencies.
 */

export type Confidence = "high" | "medium" | "low";

export type BillTypeGuess =
  | "electricity"
  | "internet"
  | "phone"
  | "rent"
  | "credit_card"
  | "subscription"
  | "water"
  | "gas"
  | "insurance"
  | "loan"
  | "shopping"
  | "food"
  | "medical"
  | "education"
  | "other";

export type HeuristicResult = {
  merchant: string | null;
  bill_number: string | null;
  bill_date: string | null;
  due_date: string | null;
  total_amount: number | null;
  subtotal: number | null;
  tax_amount: number | null;
  currency: string | null;
  category: string | null;
  bill_type: BillTypeGuess | null;
  payment_status: "paid" | "unpaid" | "unknown";
  description: string | null;
  confidence: Record<
    "merchant" | "bill_number" | "bill_date" | "due_date" | "total_amount" | "subtotal" | "tax_amount" | "category",
    Confidence
  >;
};

const MONTHS: Record<string, number> = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4, may: 5, jun: 6, june: 6,
  jul: 7, july: 7, aug: 8, august: 8, sep: 9, sept: 9, september: 9, oct: 10, october: 10,
  nov: 11, november: 11, dec: 12, december: 12,
};

const AMOUNT_RE = /(?:₹|rs\.?|inr|\$|€|£)?\s*(\d{1,3}(?:,\d{2,3})+(?:\.\d{1,2})?|\d+\.\d{1,2}|\d+)(?![\d/-])/gi;

const TOTAL_KEYWORDS: Array<[RegExp, number]> = [
  [/grand\s*total/i, 10],
  [/total\s*amount\s*(?:payable|due)/i, 10],
  [/(?:net\s*)?amount\s*payable/i, 9],
  [/net\s*payable|total\s*payable/i, 9],
  [/amount\s*due|total\s*due|balance\s*due|due\s*amount/i, 8],
  [/bill\s*amount|invoice\s*(?:total|amount)/i, 8],
  [/net\s*amount|amount\s*paid|total\s*paid/i, 7],
  [/total\s*amount/i, 6],
  [/\btotal\b/i, 4],
];
const NOT_TOTAL = /sub\s*-?\s*total|total\s*(?:tax|gst|qty|quantity|items?|discount|savings|units?)|taxable/i;

const KNOWN_MERCHANTS: Array<[RegExp, string]> = [
  [/tangedco|tneb|tamil\s*nadu\s*(?:generation|electricity)/i, "TANGEDCO"],
  [/bescom/i, "BESCOM"],
  [/kseb/i, "KSEB"],
  [/msedcl|mahavitaran/i, "MSEDCL"],
  [/tata\s*power/i, "Tata Power"],
  [/adani\s*electricity/i, "Adani Electricity"],
  [/act\s*fibernet/i, "ACT Fibernet"],
  [/jio\s*fiber/i, "JioFiber"],
  [/airtel/i, "Airtel"],
  [/\bjio\b|reliance\s*jio/i, "Jio"],
  [/\bbsnl\b/i, "BSNL"],
  [/vodafone|\bvi\b\s*(?:postpaid|prepaid)/i, "Vi"],
  [/swiggy/i, "Swiggy"],
  [/zomato/i, "Zomato"],
  [/amazon/i, "Amazon"],
  [/flipkart/i, "Flipkart"],
  [/myntra/i, "Myntra"],
  [/d\s*-?\s*mart|avenue\s*supermarts/i, "DMart"],
  [/big\s*bazaar/i, "Big Bazaar"],
  [/reliance\s*(?:fresh|smart|retail)/i, "Reliance Retail"],
  [/more\s*(?:supermarket|retail)/i, "More"],
  [/apollo\s*pharmacy|apollo\s*hospitals?/i, "Apollo"],
  [/medplus/i, "MedPlus"],
  [/netflix/i, "Netflix"],
  [/spotify/i, "Spotify"],
  [/hotstar|jiocinema/i, "JioHotstar"],
  [/youtube\s*premium/i, "YouTube Premium"],
  [/uber/i, "Uber"],
  [/\bola\b/i, "Ola"],
  [/indian\s*oil|iocl/i, "Indian Oil"],
  [/hpcl|hindustan\s*petroleum/i, "HPCL"],
  [/bpcl|bharat\s*petroleum/i, "BPCL"],
  [/indane/i, "Indane"],
  [/\blic\b|life\s*insurance\s*corporation/i, "LIC"],
];

const TYPE_RULES: Array<{ re: RegExp; type: BillTypeGuess; category: string }> = [
  { re: /electricity|tangedco|tneb|bescom|kseb|msedcl|tata\s*power|units?\s*consumed|\bkwh\b|energy\s*charges/i, type: "electricity", category: "Utilities" },
  { re: /credit\s*card|card\s*statement|minimum\s*amount\s*due|statement\s*of\s*account/i, type: "credit_card", category: "Credit Card Bill" },
  { re: /broadband|fibernet|fiber|internet|wi-?fi|xstream/i, type: "internet", category: "Internet & Phone" },
  { re: /postpaid|prepaid|mobile\s*(?:bill|services)|recharge|airtel|\bjio\b|bsnl|vodafone/i, type: "phone", category: "Internet & Phone" },
  { re: /water\s*(?:supply|charges|bill)|metro\s*water|sewerage/i, type: "water", category: "Utilities" },
  { re: /\blpg\b|indane|hp\s*gas|bharat\s*gas|piped\s*gas|cylinder/i, type: "gas", category: "Utilities" },
  { re: /\brent\b|lease|landlord|tenancy/i, type: "rent", category: "Rent" },
  { re: /netflix|spotify|prime\s*video|hotstar|youtube\s*premium|subscription|renewal|membership/i, type: "subscription", category: "Subscriptions" },
  { re: /insurance|premium\s*(?:receipt|notice)|policy\s*(?:no|number)/i, type: "insurance", category: "Insurance" },
  { re: /\bemi\b|loan\s*(?:account|repayment)|instal+ment/i, type: "loan", category: "EMI & Loans" },
  { re: /pharmacy|hospital|clinic|medical|diagnostic|apollo|medplus|tablet|capsule/i, type: "medical", category: "Health" },
  { re: /school|college|tuition|university|course\s*fee|exam\s*fee/i, type: "education", category: "Education" },
  { re: /swiggy|zomato|restaurant|bhavan|cafe|caf[eé]|coffee|bakery|dine|food|biryani|kitchen|dosa|idli|meals|pizza|burger|juice|sweets/i, type: "food", category: "Food & Dining" },
  { re: /petrol|diesel|fuel|indian\s*oil|iocl|hpcl|bpcl|filling\s*station/i, type: "other", category: "Fuel" },
  { re: /supermarket|hypermarket|grocery|groceries|d\s*-?mart|big\s*bazaar|reliance\s*fresh|kirana|vegetables|provisions/i, type: "shopping", category: "Groceries" },
  { re: /amazon|flipkart|myntra|ajio|meesho|apparel|electronics/i, type: "shopping", category: "Shopping" },
];

const TYPE_LABELS: Record<BillTypeGuess, string> = {
  electricity: "Electricity bill",
  internet: "Internet bill",
  phone: "Phone bill",
  rent: "Rent",
  credit_card: "Credit card bill",
  subscription: "Subscription",
  water: "Water bill",
  gas: "Gas bill",
  insurance: "Insurance premium",
  loan: "Loan EMI",
  shopping: "Purchase",
  food: "Food order",
  medical: "Medical bill",
  education: "Education fees",
  other: "Bill",
};

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

function toIso(year: number, month: number, day: number): string | null {
  if (year < 100) year += year >= 70 ? 1900 : 2000;
  if (month < 1 || month > 12 || day < 1 || day > 31 || year < 1990 || year > 2100) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCMonth() !== month - 1) return null;
  return `${year}-${pad(month)}-${pad(day)}`;
}

/** Finds dates in a line. Numeric dates are read day-first (Indian format). */
export function findDates(line: string): string[] {
  const results: Array<{ index: number; iso: string }> = [];
  const push = (index: number, iso: string | null) => iso && results.push({ index, iso });

  for (const m of line.matchAll(/\b(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})\b/g)) {
    push(m.index ?? 0, toIso(+m[1], +m[2], +m[3]));
  }
  for (const m of line.matchAll(/\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})\b/g)) {
    const a = +m[1];
    const b = +m[2];
    // Day-first unless that is impossible (e.g. 12/25/2026).
    push(m.index ?? 0, a <= 12 && b > 12 ? toIso(+m[3], a, b) : toIso(+m[3], b, a));
  }
  for (const m of line.matchAll(/\b(\d{1,2})(?:st|nd|rd|th)?[\s\-/.,]*([A-Za-z]{3,9})[\s\-/.,']*(\d{2,4})\b/g)) {
    const month = MONTHS[m[2].toLowerCase()];
    if (month) push(m.index ?? 0, toIso(+m[3], month, +m[1]));
  }
  for (const m of line.matchAll(/\b([A-Za-z]{3,9})[\s\-.]+(\d{1,2})(?:st|nd|rd|th)?,?[\s\-]+(\d{2,4})\b/g)) {
    const month = MONTHS[m[1].toLowerCase()];
    if (month) push(m.index ?? 0, toIso(+m[3], month, +m[2]));
  }
  return results.sort((x, y) => x.index - y.index).map((r) => r.iso);
}

export function parseAmount(raw: string): number | null {
  const n = Number.parseFloat(raw.replace(/,/g, ""));
  return Number.isFinite(n) ? n : null;
}

function amountsIn(line: string): number[] {
  const values: number[] = [];
  // Ignore dates, times, phone numbers and long identifiers before matching amounts.
  const cleaned = line
    .replace(/\b\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4}\b/g, " ")
    .replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g, " ")
    .replace(/\b\d{10,}\b/g, " ")
    .replace(/\b[A-Z]{2,}\d+[A-Z\d]*\b/g, " ");
  for (const m of cleaned.matchAll(AMOUNT_RE)) {
    const value = parseAmount(m[1]);
    if (value !== null && value > 0 && value < 1e10) values.push(value);
  }
  return values;
}

function lastAmount(lines: string[], index: number): number | null {
  const here = amountsIn(lines[index]);
  if (here.length) return here[here.length - 1];
  const next = lines[index + 1];
  if (next) {
    const nextAmounts = amountsIn(next);
    if (nextAmounts.length && !/[a-z]{4,}/i.test(next.replace(/rs|inr/gi, ""))) return nextAmounts[nextAmounts.length - 1];
  }
  return null;
}

function detectCurrency(text: string): string | null {
  if (/₹|\brs\.?\s*\d|\binr\b|rupees/i.test(text)) return "INR";
  if (/\busd\b|us\s*\$|\$\s*\d/i.test(text)) return "USD";
  if (/€|\beur\b/i.test(text)) return "EUR";
  if (/£|\bgbp\b/i.test(text)) return "GBP";
  if (/\baed\b|dirham/i.test(text)) return "AED";
  if (/\bsgd\b|s\$/i.test(text)) return "SGD";
  return null;
}

function cleanMerchant(line: string): string {
  const cleaned = line
    .replace(/[|*_=~#]+/g, " ")
    .replace(/\s{2,}/g, " ")
    .replace(/^(?:m\/s\.?|ms\.?)\s+/i, "")
    .trim()
    .slice(0, 80);
  if (cleaned === cleaned.toUpperCase() && cleaned.length > 3) {
    return cleaned.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()).replace(/\b(Pvt|Ltd|Llp|Inc)\b/g, (m) => m);
  }
  return cleaned;
}

export function parseBillText(text: string): HeuristicResult {
  const normalized = text
    .replace(/\r/g, "")
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/ /g, " ");
  const lines = normalized
    .split("\n")
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  const joined = lines.join("\n");

  const confidence: HeuristicResult["confidence"] = {
    merchant: "low",
    bill_number: "low",
    bill_date: "low",
    due_date: "low",
    total_amount: "low",
    subtotal: "low",
    tax_amount: "low",
    category: "low",
  };

  // Merchant -------------------------------------------------------------
  let merchant: string | null = null;
  const known = KNOWN_MERCHANTS.find(([re]) => re.test(joined));
  if (known) {
    merchant = known[1];
    confidence.merchant = "high";
  } else {
    const candidate = lines
      .slice(0, 6)
      .find(
        (l) =>
          /[a-z]{3,}/i.test(l) &&
          !/tax\s*invoice|^invoice|^receipt|^bill\b|gstin|phone|tel|mobile|date|email|www\.|http|cash\s*memo|original|duplicate|^page\b/i.test(l) &&
          (l.match(/\d/g)?.length ?? 0) < l.length / 3,
      );
    if (candidate) {
      merchant = cleanMerchant(candidate);
      confidence.merchant = "medium";
    }
  }

  // Bill number ----------------------------------------------------------
  let billNumber: string | null = null;
  const numberMatch =
    /(?:invoice|bill|receipt|inv|order|txn|transaction|statement)\s*(?:no\.?|number|num|#|id)\s*[:.\-#]?\s*([A-Z0-9][A-Z0-9\-/]{2,30})/i.exec(joined) ??
    /(?:invoice|bill|receipt)\s*#\s*([A-Z0-9][A-Z0-9\-/]{2,30})/i.exec(joined);
  if (numberMatch) {
    billNumber = numberMatch[1].replace(/[-/]+$/, "");
    confidence.bill_number = "high";
  }

  // Dates ------------------------------------------------------------------
  let billDate: string | null = null;
  let dueDate: string | null = null;
  lines.forEach((line, i) => {
    const probe = `${line} ${lines[i + 1] ?? ""}`;
    if (!dueDate && /due\s*date|pay\s*by|due\s*on|last\s*date|payment\s*due|pay\s*before/i.test(line)) {
      const found = findDates(probe)[0];
      if (found) {
        dueDate = found;
        confidence.due_date = "high";
      }
    }
    if (!billDate && /(?:bill|invoice|receipt|statement|issue)\s*date|date\s*of\s*(?:issue|bill|invoice)|\bdated\b|^date\b|\bdate\s*:/i.test(line) && !/due/i.test(line)) {
      const found = findDates(probe)[0];
      if (found) {
        billDate = found;
        confidence.bill_date = "high";
      }
    }
  });
  if (!billDate) {
    const all = lines.flatMap((l) => (/due|pay\s*by/i.test(l) ? [] : findDates(l)));
    if (all.length) {
      billDate = all[0];
      confidence.bill_date = "medium";
    }
  }

  // Amounts ------------------------------------------------------------------
  let total: number | null = null;
  let bestScore = -1;
  lines.forEach((line, i) => {
    if (NOT_TOTAL.test(line)) return;
    for (const [re, score] of TOTAL_KEYWORDS) {
      if (!re.test(line)) continue;
      const value = lastAmount(lines, i);
      if (value !== null && (score > bestScore || (score === bestScore && value > (total ?? 0)))) {
        total = value;
        bestScore = score;
      }
      break;
    }
  });
  if (total !== null) {
    confidence.total_amount = bestScore >= 6 ? "high" : "medium";
  } else {
    const withCurrency = lines.flatMap((l) => (/₹|rs\.?|inr/i.test(l) ? amountsIn(l) : []));
    const pool = withCurrency.length ? withCurrency : lines.flatMap((l) => amountsIn(l).filter((v) => !Number.isInteger(v)));
    if (pool.length) {
      total = Math.max(...pool);
      confidence.total_amount = "low";
    }
  }

  let subtotal: number | null = null;
  const subIndex = lines.findIndex((l) => /sub\s*-?\s*total|taxable\s*(?:value|amount)|amount\s*before\s*tax/i.test(l));
  if (subIndex >= 0) {
    subtotal = lastAmount(lines, subIndex);
    if (subtotal !== null) confidence.subtotal = "high";
  }

  let tax: number | null = null;
  const totalTaxIndex = lines.findIndex((l) => /total\s*(?:tax|gst)/i.test(l));
  if (totalTaxIndex >= 0) {
    tax = lastAmount(lines, totalTaxIndex);
  } else {
    let sum = 0;
    let found = false;
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      if (/gstin|tax\s*invoice|hsn|sac|tax\s*(?:id|no)/i.test(line)) continue;
      if (/\b(?:c|s|i|u)?gst\b|\bvat\b|\bcess\b|\btax\b/i.test(line)) {
        const value = lastAmount(lines, i);
        // Skip rate-only lines such as "CGST 9%".
        if (value !== null && !(new RegExp(`${value}\\s*%`).test(line) && amountsIn(line).length === 1)) {
          sum += value;
          found = true;
        }
      }
    }
    if (found) tax = Math.round(sum * 100) / 100;
  }
  if (tax !== null) confidence.tax_amount = totalTaxIndex >= 0 ? "high" : "medium";
  if (tax !== null && total !== null && tax >= total) {
    tax = null;
    confidence.tax_amount = "low";
  }
  if (subtotal === null && total !== null && tax !== null) {
    subtotal = Math.round((total - tax) * 100) / 100;
    confidence.subtotal = "medium";
  }

  // Type / category ------------------------------------------------------------
  const rule = TYPE_RULES.find((r) => r.re.test(joined));
  const billType = rule?.type ?? null;
  const category = rule?.category ?? null;
  if (rule) confidence.category = "medium";

  // Payment status ----------------------------------------------------------------
  let status: HeuristicResult["payment_status"] = "unknown";
  const paidSignals = /\bpaid\b|payment\s*(?:received|successful)|amount\s*paid|txn\s*success|transaction\s*successful|thank\s*you\s*for\s*(?:your\s*)?(?:payment|shopping|visiting)|cash\s*received|paid\s*via|upi\s*ref/i;
  const unpaidSignals = /amount\s*due|due\s*date|pay\s*by|balance\s*due|amount\s*payable|unpaid|outstanding|last\s*date/i;
  if (unpaidSignals.test(joined) && !/\b(?:amount\s*)?paid\b(?!\s*by)/i.test(joined)) status = "unpaid";
  else if (paidSignals.test(joined)) status = "paid";
  else if (!dueDate && (billType === "food" || billType === "shopping" || billType === "medical")) status = "paid";
  else if (dueDate) status = "unpaid";

  const description = billType
    ? `${TYPE_LABELS[billType]}${merchant ? ` — ${merchant}` : ""}`
    : merchant
      ? `Bill — ${merchant}`
      : null;

  return {
    merchant,
    bill_number: billNumber,
    bill_date: billDate,
    due_date: dueDate,
    total_amount: total,
    subtotal,
    tax_amount: tax,
    currency: detectCurrency(joined),
    category,
    bill_type: billType,
    payment_status: status,
    description,
    confidence,
  };
}
