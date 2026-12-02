import { describe, expect, it } from "vitest";
import { PLANS, planChapters, planDay } from "@/lib/bible/plans";
import { BOOKS } from "@/lib/bible/books";
import { csvCell } from "@/features/finance/lib/export";
import { formatCurrency, parseDate, toISODate } from "@/lib/format";
import { safeFileName, sniffMime } from "@/lib/files";
import { extractiveSummary } from "@/lib/ai/summarize";
import { safeNextPath } from "@/schemas/auth";
import { moneySchema } from "@/schemas/finance";
import { youtubeId } from "@/services/library";

describe("bible plans", () => {
  it("covers every chapter exactly once per plan", () => {
    for (const plan of PLANS) {
      const seen = new Set<string>();
      let total = 0;
      for (let d = 1; d <= plan.days; d++) {
        for (const c of planChapters(plan, d)) {
          seen.add(`${c.book}${c.chapter}`);
          total += 1;
        }
      }
      expect(seen.size).toBe(total);
    }
    const all = BOOKS.reduce((s, b) => s + b.chapters, 0);
    expect(all).toBe(1189);
    const year = PLANS.find((p) => p.id === "bible-year")!;
    expect(new Set(Array.from({ length: 365 }, (_, i) => planChapters(year, i + 1)).flat().map((c) => `${c.book}${c.chapter}`)).size).toBe(1189);
    expect(planDay(year, "2026-01-01", "2026-01-01")).toBe(1);
    expect(planDay(year, "2020-01-01", "2026-01-01")).toBe(365);
  });
});

describe("formatting & validation", () => {
  it("formats INR with Indian grouping", () => {
    expect(formatCurrency(125000.5, "INR")).toBe("₹1,25,000.50");
    expect(formatCurrency(-450, "INR")).toBe("−₹450");
  });
  it("parses local dates without timezone drift", () => {
    expect(toISODate(parseDate("2026-03-01"))).toBe("2026-03-01");
  });
  it("neutralises CSV formula injection", () => {
    expect(csvCell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
    expect(csvCell('a,"b"')).toBe('"a,""b"""');
  });
  it("only allows same-origin relative redirects", () => {
    expect(safeNextPath("/finance")).toBe("/finance");
    expect(safeNextPath("//evil.com")).toBe("/overview");
    expect(safeNextPath("https://evil.com")).toBe("/overview");
  });
  it("parses money input", () => {
    expect(moneySchema.parse("₹1,250.555")).toBe(1250.56);
    expect(moneySchema.safeParse("0").success).toBe(false);
  });
  it("sniffs file types from magic bytes", async () => {
    expect(await sniffMime(new Blob([new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d])]))).toBe("application/pdf");
    expect(await sniffMime(new Blob([new TextEncoder().encode("<html>")]))).toBeNull();
    expect(safeFileName("../../etc/passwd")).toBe("etc-passwd");
  });
  it("extracts YouTube ids", () => {
    expect(youtubeId("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1")).toBe("dQw4w9WgXcQ");
    expect(youtubeId("https://youtu.be/dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
    expect(youtubeId("https://example.com/watch?v=dQw4w9WgXcQ")).toBeNull();
  });
  it("builds extractive summaries", () => {
    const text = "Postgres supports full text search. It uses tsvector and tsquery types. GIN indexes make search fast. Many apps use it. Search ranking uses ts_rank.";
    const summary = extractiveSummary(text, 2);
    expect(summary.split(". ").length).toBeLessThanOrEqual(3);
    expect(summary.length).toBeGreaterThan(20);
  });
});
