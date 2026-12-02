"use client";

import { formatCurrency, formatDate } from "@/lib/format";
import type { LedgerRow } from "@/types/database";

export function csvCell(value: unknown): string {
  const text = value === null || value === undefined ? "" : String(value);
  // Neutralise spreadsheet formula injection and quote special characters.
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportLedgerCsv(rows: LedgerRow[], range: { from: string; to: string }) {
  const header = ["Date", "Type", "Title", "Category", "Payment method", "Amount", "Currency", "Description", "Notes", "Tags"];
  const lines = [
    header.join(","),
    ...rows.map((r) =>
      [
        r.occurred_on,
        r.kind,
        r.title,
        r.category_name ?? "",
        r.payment_method_name ?? "",
        (r.kind === "expense" ? -r.amount : r.amount).toFixed(2),
        r.currency,
        r.description ?? "",
        r.notes ?? "",
        r.tags.join("; "),
      ]
        .map(csvCell)
        .join(","),
    ),
  ];
  download(new Blob(["﻿" + lines.join("\n")], { type: "text/csv;charset=utf-8" }), `life-os-transactions-${range.from}-to-${range.to}.csv`);
}

/** Generates a simple paginated PDF statement with totals (jsPDF, loaded on demand). */
export async function exportLedgerPdf(
  rows: LedgerRow[],
  range: { from: string; to: string },
  currency: string,
  ownerName: string,
) {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const width = doc.internal.pageSize.getWidth();
  const height = doc.internal.pageSize.getHeight();
  const margin = 40;
  // jsPDF's built-in fonts are Latin-1; use ISO codes instead of ₹ and strip other glyphs.
  const money = (v: number) => `${currency} ${formatCurrency(v, currency).replace(/[^\d.,\-−]/g, "").replace("−", "-")}`;
  const latin = (s: string) => s.replace(/[^\x20-\x7E]/g, "?");

  const income = rows.filter((r) => r.kind === "income").reduce((s, r) => s + r.amount, 0);
  const expenses = rows.filter((r) => r.kind === "expense").reduce((s, r) => s + r.amount, 0);

  let y = margin;
  doc.setFont("helvetica", "bold").setFontSize(16).text("Personal Life OS - Statement", margin, y);
  y += 18;
  doc.setFont("helvetica", "normal").setFontSize(10).setTextColor(110);
  doc.text(latin(`${ownerName} - ${formatDate(range.from)} to ${formatDate(range.to)}`), margin, y);
  y += 24;
  doc.setTextColor(20).setFontSize(11);
  doc.text(`Income: ${money(income)}`, margin, y);
  doc.text(`Expenses: ${money(expenses)}`, margin + 180, y);
  doc.text(`Net: ${money(income - expenses)}`, margin + 360, y);
  y += 24;

  const cols = [
    { label: "Date", x: margin },
    { label: "Title", x: margin + 70 },
    { label: "Category", x: margin + 250 },
    { label: "Method", x: margin + 360 },
    { label: "Amount", x: width - margin, align: "right" as const },
  ];
  const drawHeader = () => {
    doc.setFont("helvetica", "bold").setFontSize(9).setTextColor(90);
    for (const c of cols) doc.text(c.label, c.x, y, c.align ? { align: c.align } : undefined);
    y += 6;
    doc.setDrawColor(220).line(margin, y, width - margin, y);
    y += 14;
    doc.setFont("helvetica", "normal").setTextColor(20);
  };
  drawHeader();

  for (const r of rows) {
    if (y > height - margin) {
      doc.addPage();
      y = margin;
      drawHeader();
    }
    const amount = r.kind === "expense" ? -r.amount : r.amount;
    doc.text(r.occurred_on, cols[0].x, y);
    doc.text(latin(r.title).slice(0, 34), cols[1].x, y);
    doc.text(latin(r.category_name ?? "-").slice(0, 20), cols[2].x, y);
    doc.text(latin(r.payment_method_name ?? "-").slice(0, 16), cols[3].x, y);
    doc.setTextColor(amount < 0 ? 190 : 20, amount < 0 ? 40 : 130, amount < 0 ? 40 : 80);
    doc.text(money(amount), cols[4].x, y, { align: "right" });
    doc.setTextColor(20);
    y += 16;
  }

  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i += 1) {
    doc.setPage(i).setFontSize(8).setTextColor(140);
    doc.text(`Page ${i} of ${pages} - generated ${new Date().toLocaleString("en-IN")}`, margin, height - 20);
  }
  doc.save(`life-os-statement-${range.from}-to-${range.to}.pdf`);
}
