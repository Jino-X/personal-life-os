/**
 * Locale-aware formatting helpers. Currency defaults to INR (₹) with Indian
 * digit grouping; the user's preferred currency comes from their profile.
 */

const currencyFormatters = new Map<string, Intl.NumberFormat>();

export function formatCurrency(
  amount: number | string | null | undefined,
  currency = "INR",
  options: { compact?: boolean; locale?: string; signed?: boolean } = {},
): string {
  const value = typeof amount === "string" ? Number.parseFloat(amount) : (amount ?? 0);
  const safe = Number.isFinite(value) ? value : 0;
  const locale = options.locale ?? (currency === "INR" ? "en-IN" : undefined);
  const whole = Number.isInteger(Math.round(safe * 100) / 100);
  const key = `${locale}|${currency}|${options.compact ? "c" : "f"}|${whole ? "i" : "d"}`;
  let fmt = currencyFormatters.get(key);
  if (!fmt) {
    try {
      fmt = new Intl.NumberFormat(locale, {
        style: "currency",
        currency,
        notation: options.compact ? "compact" : "standard",
        maximumFractionDigits: options.compact ? 1 : 2,
        minimumFractionDigits: options.compact || whole ? 0 : 2,
      });
    } catch {
      fmt = new Intl.NumberFormat(locale, { style: "currency", currency: "INR" });
    }
    currencyFormatters.set(key, fmt);
  }
  const text = fmt.format(Math.abs(safe));
  if (options.signed) return `${safe < 0 ? "−" : "+"}${text}`;
  return safe < 0 ? `−${text}` : text;
}

export function formatNumber(value: number, maximumFractionDigits = 1): string {
  return new Intl.NumberFormat("en-IN", { maximumFractionDigits }).format(value);
}

export function formatPercent(value: number, digits = 0): string {
  if (!Number.isFinite(value)) return "0%";
  return `${value.toFixed(digits)}%`;
}

export function formatDate(
  value: string | Date | null | undefined,
  options: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" },
  locale = "en-IN",
): string {
  if (!value) return "—";
  const date = typeof value === "string" ? parseDate(value) : value;
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat(locale, options).format(date);
}

export function formatDateTime(value: string | Date | null | undefined, locale = "en-IN"): string {
  return formatDate(value, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }, locale);
}

export function formatRelative(value: string | Date | null | undefined, locale = "en"): string {
  if (!value) return "";
  const date = typeof value === "string" ? new Date(value) : value;
  const diffSec = Math.round((date.getTime() - Date.now()) / 1000);
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  const abs = Math.abs(diffSec);
  if (abs < 60) return rtf.format(diffSec, "second");
  if (abs < 3600) return rtf.format(Math.round(diffSec / 60), "minute");
  if (abs < 86400) return rtf.format(Math.round(diffSec / 3600), "hour");
  if (abs < 86400 * 30) return rtf.format(Math.round(diffSec / 86400), "day");
  if (abs < 86400 * 365) return rtf.format(Math.round(diffSec / (86400 * 30)), "month");
  return rtf.format(Math.round(diffSec / (86400 * 365)), "year");
}

/** Parses "YYYY-MM-DD" as a local date (avoids UTC off-by-one). */
export function parseDate(value: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return new Date(value);
}

/** Formats a Date as local "YYYY-MM-DD". */
export function toISODate(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function startOfMonth(date: Date = new Date()): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

export function endOfMonth(date: Date = new Date()): Date {
  return new Date(date.getFullYear(), date.getMonth() + 1, 0);
}

export function addDays(date: Date, days: number): Date {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

export function addMonths(date: Date, months: number): Date {
  const next = new Date(date.getFullYear(), date.getMonth() + months, 1);
  const lastDay = endOfMonth(next).getDate();
  next.setDate(Math.min(date.getDate(), lastDay));
  return next;
}

export function daysUntil(value: string | Date): number {
  const date = typeof value === "string" ? parseDate(value) : value;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(date);
  target.setHours(0, 0, 0, 0);
  return Math.round((target.getTime() - today.getTime()) / 86400000);
}

export function monthLabel(value: string | Date, locale = "en-IN"): string {
  return formatDate(value, { month: "short", year: "2-digit" }, locale);
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  return `${(bytes / 1024 ** i).toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

export const SUPPORTED_CURRENCIES = [
  { code: "INR", label: "Indian Rupee (₹)" },
  { code: "USD", label: "US Dollar ($)" },
  { code: "EUR", label: "Euro (€)" },
  { code: "GBP", label: "British Pound (£)" },
  { code: "AED", label: "UAE Dirham (د.إ)" },
  { code: "SGD", label: "Singapore Dollar (S$)" },
  { code: "AUD", label: "Australian Dollar (A$)" },
  { code: "CAD", label: "Canadian Dollar (C$)" },
  { code: "JPY", label: "Japanese Yen (¥)" },
  { code: "LKR", label: "Sri Lankan Rupee (Rs)" },
  { code: "MYR", label: "Malaysian Ringgit (RM)" },
] as const;
