"use client";

import { generateJson } from "@/lib/ai/webllm";
import { parseBillText, type Confidence, type HeuristicResult } from "@/lib/bills/heuristic-parser";
import { extractText, type OcrProgress, type OcrResult } from "@/lib/ocr/ocr";
import { BILL_EXTRACTION_JSON_SCHEMA, billExtractionSchema, type BillExtraction, type ExtractionField } from "@/schemas/bill";
import { BILL_TYPES } from "@/types/database";

export type ExtractionStage =
  | { step: "ocr"; progress: number; message: string }
  | { step: "ai"; progress: number; message: string }
  | { step: "done"; progress: 1; message: string };

export type ExtractionOutcome = {
  ocr: OcrResult;
  extraction: BillExtraction;
  source: "webllm" | "heuristic";
  confidence: Partial<Record<ExtractionField, Confidence>>;
  /** Values the pattern matcher found that differ from the AI's answer. */
  alternatives: Partial<Record<ExtractionField, string | number>>;
  warnings: string[];
};

const SYSTEM_PROMPT = `You extract structured data from OCR text of bills, invoices and receipts (mostly Indian).
Rules:
- Respond with a single JSON object that matches the schema. Use null when a value is missing or unclear — never guess.
- Dates must be YYYY-MM-DD. Numeric Indian dates are day-first (05/11/2026 = 2026-11-05).
- Amounts are plain numbers without currency symbols or thousands separators.
- total_amount is the final amount payable or paid (Grand Total / Amount Payable / Total Due), not a line item.
- tax_amount is the total of GST/CGST/SGST/IGST/VAT/cess. subtotal is the amount before tax.
- currency is an ISO 4217 code (₹/Rs/INR → INR).
- bill_type is one of: ${BILL_TYPES.filter((t) => t !== "custom").join(", ")}.
- category is a short spending category such as Groceries, Food & Dining, Utilities, Internet & Phone, Rent, Fuel, Health, Shopping, Subscriptions, Insurance, EMI & Loans, Credit Card Bill, Education.
- payment_status is "paid" when the document says it was paid, "unpaid" when an amount is due, else "unknown".
- description is one short sentence describing what the bill is for.`;

function nullIfEmpty(value: unknown): unknown {
  if (value === undefined || value === "" || value === "null" || value === "N/A") return null;
  return value;
}

function coerceNumber(value: unknown): number | null {
  const v = nullIfEmpty(value);
  if (v === null) return null;
  if (typeof v === "number") return Number.isFinite(v) ? Math.round(v * 100) / 100 : null;
  const n = Number.parseFloat(String(v).replace(/[^\d.-]/g, ""));
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
}

function coerceDate(value: unknown): string | null {
  const v = nullIfEmpty(value);
  if (typeof v !== "string") return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v.trim());
  if (!m) return null;
  const date = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return Number.isNaN(date.getTime()) || +m[1] < 1990 || +m[1] > 2100 ? null : `${m[1]}-${m[2]}-${m[3]}`;
}

function coerceString(value: unknown, max: number): string | null {
  const v = nullIfEmpty(value);
  if (typeof v !== "string") return null;
  const trimmed = v.trim().slice(0, max);
  return trimmed || null;
}

/** Normalises loosely-typed model output, then validates it strictly with Zod. */
export function validateLlmExtraction(raw: unknown): BillExtraction | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const billType = typeof r.bill_type === "string" && (BILL_TYPES as readonly string[]).includes(r.bill_type) ? r.bill_type : null;
  const currency = typeof r.currency === "string" ? r.currency.trim().toUpperCase().replace("RS", "INR").slice(0, 3) : null;
  const candidate = {
    merchant: coerceString(r.merchant, 160),
    bill_number: coerceString(r.bill_number, 80),
    bill_date: coerceDate(r.bill_date),
    due_date: coerceDate(r.due_date),
    total_amount: coerceNumber(r.total_amount),
    subtotal: coerceNumber(r.subtotal),
    tax_amount: coerceNumber(r.tax_amount),
    currency: currency && /^[A-Z]{3}$/.test(currency) ? currency : null,
    category: coerceString(r.category, 60),
    bill_type: billType,
    payment_status: r.payment_status === "paid" || r.payment_status === "unpaid" ? r.payment_status : "unknown",
    description: coerceString(r.description, 500),
  };
  const parsed = billExtractionSchema.safeParse(candidate);
  return parsed.success ? parsed.data : null;
}

function fromHeuristic(h: HeuristicResult): BillExtraction {
  const { confidence: _confidence, ...rest } = h;
  void _confidence;
  return billExtractionSchema.parse(rest);
}

const COMPARED: ExtractionField[] = ["merchant", "bill_number", "bill_date", "due_date", "total_amount", "subtotal", "tax_amount"];

function same(a: unknown, b: unknown): boolean {
  if (a === null || b === null) return a === b;
  if (typeof a === "number" && typeof b === "number") return Math.abs(a - b) < 0.011;
  return String(a).toLowerCase().replace(/\W/g, "") === String(b).toLowerCase().replace(/\W/g, "");
}

/** Combines AI and pattern-matching results and decides what needs the user's attention. */
export function mergeResults(ai: BillExtraction | null, heuristic: HeuristicResult): Omit<ExtractionOutcome, "ocr"> {
  const base = fromHeuristic(heuristic);
  const warnings: string[] = [];
  const confidence: ExtractionOutcome["confidence"] = { ...heuristic.confidence };
  const alternatives: ExtractionOutcome["alternatives"] = {};

  if (!ai) {
    if (base.total_amount === null) warnings.push("We couldn't find the total amount — please enter it.");
    return { extraction: base, source: "heuristic", confidence, alternatives, warnings };
  }

  const merged: BillExtraction = { ...ai };
  for (const field of COMPARED) {
    const a = ai[field];
    const h = base[field];
    if (a === null && h !== null) {
      (merged as Record<string, unknown>)[field] = h;
      confidence[field] = heuristic.confidence[field as keyof HeuristicResult["confidence"]] === "high" ? "medium" : "low";
    } else if (a !== null && h !== null && !same(a, h)) {
      confidence[field] = "low";
      alternatives[field] = h as string | number;
    } else if (a !== null && h !== null) {
      confidence[field] = "high";
    } else if (a !== null) {
      confidence[field] = "medium";
    } else {
      confidence[field] = "low";
    }
  }
  merged.currency ??= base.currency;
  merged.category ??= base.category;
  merged.bill_type ??= base.bill_type;
  if (merged.payment_status === "unknown") merged.payment_status = base.payment_status;
  merged.description ??= base.description;
  confidence.category = merged.category ? "medium" : "low";

  if (merged.total_amount === null) warnings.push("We couldn't find the total amount — please enter it.");
  if (Object.keys(alternatives).length) {
    warnings.push("The AI and the pattern matcher disagreed on some fields. They're highlighted — please check them.");
  }
  if (merged.subtotal !== null && merged.tax_amount !== null && merged.total_amount !== null) {
    const diff = Math.abs(merged.subtotal + merged.tax_amount - merged.total_amount);
    if (diff > Math.max(1, merged.total_amount * 0.02)) {
      warnings.push("Subtotal + tax doesn't add up to the total (discounts or rounding?). Please verify.");
      confidence.total_amount = "low";
    }
  }
  return { extraction: merged, source: "webllm", confidence, alternatives, warnings };
}

/**
 * Full pipeline: OCR / PDF text → (optional) WebLLM JSON extraction →
 * Zod validation → merge with the heuristic parser. Never saves anything;
 * the caller shows the result for confirmation.
 */
export async function extractBill(
  file: File,
  options: {
    useAi: boolean;
    modelId: string;
    onStage: (stage: ExtractionStage) => void;
    ensureModel: () => Promise<boolean>;
    signal?: AbortSignal;
  },
): Promise<ExtractionOutcome> {
  const ocr = await extractText(
    file,
    (p: OcrProgress) => options.onStage({ step: "ocr", progress: p.progress, message: p.message }),
    options.signal,
  );
  if (!ocr.text.trim()) {
    throw new Error("No readable text was found. Try a sharper, well-lit photo or enter the details manually.");
  }
  const heuristic = parseBillText(ocr.text);

  let ai: BillExtraction | null = null;
  const warnings: string[] = [];
  if (options.useAi) {
    options.onStage({ step: "ai", progress: 0, message: "Starting on-device AI…" });
    const ready = await options.ensureModel();
    if (ready) {
      options.onStage({ step: "ai", progress: 0.6, message: "Understanding the bill…" });
      try {
        const raw = await generateJson({
          modelId: options.modelId,
          system: SYSTEM_PROMPT,
          user: `OCR text:\n"""\n${ocr.text.slice(0, 3500)}\n"""`,
          schema: BILL_EXTRACTION_JSON_SCHEMA as unknown as Record<string, unknown>,
          maxTokens: 400,
          signal: options.signal,
        });
        ai = validateLlmExtraction(raw);
        if (!ai) warnings.push("The AI response didn't pass validation, so pattern matching was used instead.");
      } catch (error) {
        if ((error as Error).name === "AbortError") throw error;
        warnings.push("On-device AI failed, so pattern matching was used instead.");
      }
    } else {
      warnings.push("On-device AI isn't available on this device, so pattern matching was used.");
    }
  }

  const merged = mergeResults(ai, heuristic);
  if (ocr.confidence !== null && ocr.confidence < 60) {
    merged.warnings.unshift("The photo was hard to read. Double-check every field.");
  }
  options.onStage({ step: "done", progress: 1, message: "Done" });
  return { ocr, ...merged, warnings: [...warnings, ...merged.warnings] };
}
