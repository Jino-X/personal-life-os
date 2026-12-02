/**
 * Natural-language date parsing for assistant commands (English + common
 * Tamil words). Pure functions; `now` is injectable for tests.
 */

const MONTHS: Record<string, number> = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4, may: 5, jun: 6, june: 6,
  jul: 7, july: 7, aug: 8, august: 8, sep: 9, sept: 9, september: 9, oct: 10, october: 10,
  nov: 11, november: 11, dec: 12, december: 12,
};
const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const NUMBER_WORDS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
};

function iso(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function addDays(d: Date, n: number): Date {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() + n);
  return x;
}

export function wordToNumber(word: string): number | null {
  if (/^\d+$/.test(word)) return Number(word);
  return NUMBER_WORDS[word.toLowerCase()] ?? null;
}

/**
 * Finds a date in free text. `prefer` decides the year for "December 10":
 * "future" (reminders) rolls to next year if already past; "past" (expenses)
 * rolls back a year if it would be in the future.
 */
export function parseNaturalDate(text: string, prefer: "future" | "past", now = new Date()): string | null {
  const t = text.toLowerCase();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  if (/\b(day after tomorrow)\b|நாளை மறுநாள்/.test(t)) return iso(addDays(today, 2));
  if (/\btomorrow\b|நாளை/.test(t)) return iso(addDays(today, 1));
  if (/\byesterday\b|நேற்று/.test(t)) return iso(addDays(today, -1));
  if (/\btoday\b|\btonight\b|இன்று/.test(t)) return iso(today);

  const inDays = /\bin\s+(\d+|one|two|three|four|five|six|seven|ten)\s+(day|days|week|weeks)\b/.exec(t);
  if (inDays) {
    const n = wordToNumber(inDays[1]) ?? 0;
    return iso(addDays(today, inDays[2].startsWith("week") ? n * 7 : n));
  }
  const ago = /\b(\d+|one|two|three|four|five|six|seven)\s+days?\s+ago\b/.exec(t);
  if (ago) return iso(addDays(today, -(wordToNumber(ago[1]) ?? 0)));

  const weekday = /\b(next|this|last)?\s*(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/.exec(t);
  if (weekday) {
    const target = WEEKDAYS.indexOf(weekday[2]);
    let diff = target - today.getDay();
    if (weekday[1] === "last" || (prefer === "past" && !weekday[1])) {
      if (diff >= 0) diff -= 7;
    } else {
      if (diff <= 0) diff += 7;
      if (weekday[1] === "next" && diff < 7 && target <= today.getDay()) diff += 0;
    }
    return iso(addDays(today, diff));
  }

  const build = (year: number | null, month: number, day: number): string | null => {
    if (month < 1 || month > 12 || day < 1 || day > 31) return null;
    let y = year ?? today.getFullYear();
    if (y < 100) y += 2000;
    let candidate = new Date(y, month - 1, day);
    if (candidate.getMonth() !== month - 1) return null;
    if (year === null) {
      if (prefer === "future" && candidate < today) candidate = new Date(y + 1, month - 1, day);
      if (prefer === "past" && candidate > today) candidate = new Date(y - 1, month - 1, day);
    }
    return iso(candidate);
  };

  // "December 10", "Dec 10th, 2026"
  let m = /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s*(\d{4}))?\b/.exec(t);
  if (m) return build(m[3] ? Number(m[3]) : null, MONTHS[m[1]], Number(m[2]));
  // "10 December", "10th of Dec 2026"
  m = /\b(\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?:,?\s*(\d{4}))?\b/.exec(t);
  if (m) return build(m[3] ? Number(m[3]) : null, MONTHS[m[2]], Number(m[1]));
  // ISO or day-first numeric
  m = /\b(\d{4})-(\d{2})-(\d{2})\b/.exec(t);
  if (m) return build(Number(m[1]), Number(m[2]), Number(m[3]));
  m = /\b(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?\b/.exec(t);
  if (m) return build(m[3] ? Number(m[3]) : null, Number(m[2]), Number(m[1]));
  // "on the 15th"
  m = /\bon\s+the\s+(\d{1,2})(?:st|nd|rd|th)\b/.exec(t);
  if (m) {
    const day = Number(m[1]);
    let candidate = new Date(today.getFullYear(), today.getMonth(), day);
    if (prefer === "future" && candidate < today) candidate = new Date(today.getFullYear(), today.getMonth() + 1, day);
    return iso(candidate);
  }
  return null;
}

/** "at 5pm", "at 17:30", "at 9 in the morning" → "HH:MM". */
export function parseTime(text: string): string | null {
  const t = text.toLowerCase();
  const m = /\bat\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?/.exec(t);
  if (!m) {
    if (/\bmorning\b|காலை/.test(t)) return "09:00";
    if (/\bevening\b|மாலை/.test(t)) return "18:00";
    if (/\bnight\b|இரவு/.test(t)) return "20:00";
    return null;
  }
  let hour = Number(m[1]);
  const minute = Number(m[2] ?? 0);
  const suffix = m[3]?.replace(/\./g, "");
  if (suffix === "pm" && hour < 12) hour += 12;
  if (suffix === "am" && hour === 12) hour = 0;
  if (!suffix && hour < 7) hour += 12; // "at 5" most likely means 5 pm
  if (hour > 23 || minute > 59) return null;
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}
