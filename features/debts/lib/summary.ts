import { daysUntil, formatDate } from "@/lib/format";
import type { DebtDirection, DebtRow } from "@/types/database";

type Balance = Pick<DebtRow, "principal" | "additional_amount" | "repaid_amount" | "interest_paid" | "outstanding">;

/** Everything borrowed (or lent) on this record: the original amount plus later additions. */
export function totalAmount(d: Pick<DebtRow, "principal" | "additional_amount">): number {
  return d.principal + d.additional_amount;
}

/** The part of the repayments that reduced the balance (interest excluded). */
export function principalRepaid(d: Pick<DebtRow, "repaid_amount" | "interest_paid">): number {
  return d.repaid_amount - d.interest_paid;
}

export function repaidPercent(d: Balance): number {
  const total = totalAmount(d);
  if (total <= 0) return 0;
  return Math.min(Math.max((principalRepaid(d) / total) * 100, 0), 100);
}

/** Simple-interest estimate for one month on what is still outstanding. */
export function monthlyInterest(d: Pick<DebtRow, "interest_rate" | "interest_period" | "outstanding">): number | null {
  if (!d.interest_rate || d.outstanding <= 0) return null;
  const monthlyRate = d.interest_period === "month" ? d.interest_rate : d.interest_rate / 12;
  return Math.round(d.outstanding * monthlyRate) / 100;
}

export type DueTone = "settled" | "none" | "overdue" | "soon" | "later";
export type DueState = { tone: DueTone; days: number | null };

/** Where a record stands against its due date. "soon" = within `soonDays`. */
export function dueState(d: Pick<DebtRow, "status" | "due_date" | "outstanding">, soonDays = 7): DueState {
  if (d.status === "settled" || d.outstanding <= 0) return { tone: "settled", days: null };
  if (!d.due_date) return { tone: "none", days: null };
  const days = daysUntil(d.due_date);
  return { tone: days < 0 ? "overdue" : days <= soonDays ? "soon" : "later", days };
}

export function dueText(d: Pick<DebtRow, "status" | "due_date" | "outstanding" | "settled_on">): string {
  const state = dueState(d);
  const days = state.days ?? 0;
  switch (state.tone) {
    case "settled":
      return d.settled_on ? `Settled ${formatDate(d.settled_on)}` : "Settled";
    case "none":
      return "No due date";
    case "overdue":
      return `Overdue by ${-days} day${days === -1 ? "" : "s"}`;
    case "soon":
      return days === 0 ? "Due today" : days === 1 ? "Due tomorrow" : `Due in ${days} days`;
    case "later":
      return `Due ${formatDate(d.due_date)}`;
  }
}

export type DirectionSummary = {
  /** Still outstanding across active records. */
  outstanding: number;
  count: number;
  overdue: number;
  overdueCount: number;
  /** Outstanding on records due within the horizon (not yet overdue). */
  dueSoon: number;
  dueSoonCount: number;
  /** The active record with the nearest due date that isn't overdue. */
  next: DebtRow | null;
  /** Estimated interest per month across active records. */
  interestPerMonth: number;
};

function emptySummary(): DirectionSummary {
  return { outstanding: 0, count: 0, overdue: 0, overdueCount: 0, dueSoon: 0, dueSoonCount: 0, next: null, interestPerMonth: 0 };
}

export function summarizeDebts(debts: DebtRow[], horizonDays = 30): Record<DebtDirection, DirectionSummary> {
  const out: Record<DebtDirection, DirectionSummary> = { borrowed: emptySummary(), lent: emptySummary() };
  for (const d of debts) {
    if (d.status !== "active" || d.outstanding <= 0) continue;
    const s = out[d.direction];
    s.outstanding += d.outstanding;
    s.count += 1;
    s.interestPerMonth += monthlyInterest(d) ?? 0;
    if (!d.due_date) continue;
    const days = daysUntil(d.due_date);
    if (days < 0) {
      s.overdue += d.outstanding;
      s.overdueCount += 1;
    } else {
      if (days <= horizonDays) {
        s.dueSoon += d.outstanding;
        s.dueSoonCount += 1;
      }
      if (!s.next || (s.next.due_date && d.due_date < s.next.due_date)) s.next = d;
    }
  }
  for (const s of Object.values(out)) {
    s.outstanding = Math.round(s.outstanding * 100) / 100;
    s.interestPerMonth = Math.round(s.interestPerMonth * 100) / 100;
  }
  return out;
}
