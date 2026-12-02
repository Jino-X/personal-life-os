import { addMonths, endOfMonth, startOfMonth, toISODate } from "@/lib/format";

export type PeriodPreset = "this-month" | "last-month" | "last-3-months" | "this-year" | "last-year" | "custom";

export type Period = { preset: PeriodPreset; from: string; to: string };

export const PERIOD_LABELS: Record<PeriodPreset, string> = {
  "this-month": "This month",
  "last-month": "Last month",
  "last-3-months": "Last 3 months",
  "this-year": "This year",
  "last-year": "Last year",
  custom: "Custom range",
};

export function periodFor(preset: PeriodPreset, today = new Date()): Period {
  switch (preset) {
    case "last-month": {
      const prev = addMonths(startOfMonth(today), -1);
      return { preset, from: toISODate(prev), to: toISODate(endOfMonth(prev)) };
    }
    case "last-3-months":
      return { preset, from: toISODate(addMonths(startOfMonth(today), -2)), to: toISODate(endOfMonth(today)) };
    case "this-year":
      return { preset, from: `${today.getFullYear()}-01-01`, to: `${today.getFullYear()}-12-31` };
    case "last-year":
      return { preset, from: `${today.getFullYear() - 1}-01-01`, to: `${today.getFullYear() - 1}-12-31` };
    case "this-month":
    case "custom":
    default:
      return { preset, from: toISODate(startOfMonth(today)), to: toISODate(endOfMonth(today)) };
  }
}

export function previousPeriod(period: Period): Period {
  const from = new Date(`${period.from}T00:00:00`);
  const to = new Date(`${period.to}T00:00:00`);
  const days = Math.round((to.getTime() - from.getTime()) / 86400000) + 1;
  const prevTo = new Date(from);
  prevTo.setDate(prevTo.getDate() - 1);
  const prevFrom = new Date(prevTo);
  prevFrom.setDate(prevFrom.getDate() - days + 1);
  return { preset: "custom", from: toISODate(prevFrom), to: toISODate(prevTo) };
}
