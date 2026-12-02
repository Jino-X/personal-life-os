import { BOOKS, chaptersOf, type ChapterRef } from "@/lib/bible/books";

export type PlanPortion = { label: { en: string; ta: string }; chapters: ChapterRef[] };
export type ReadingPlan = {
  id: string;
  days: number;
  name: { en: string; ta: string };
  description: { en: string; ta: string };
  portions: (day: number) => PlanPortion[];
};

/** Evenly splits `list` across `days`; day is 1-based. Every day gets at least one item. */
function slice<T>(list: T[], days: number, day: number): T[] {
  const start = Math.floor((list.length * (day - 1)) / days);
  const end = Math.floor((list.length * day) / days);
  return list.slice(start, Math.max(end, start + 1));
}

const OT_WITHOUT_PSALMS = chaptersOf(BOOKS.filter((b) => b.testament === "OT" && b.id !== "PSA").map((b) => b.id));
const NT = chaptersOf(BOOKS.filter((b) => b.testament === "NT").map((b) => b.id));
const PSALMS = chaptersOf(["PSA"]);
// Interleave Psalms into the NT track so every day has at least one chapter.
const NT_AND_PSALMS: ChapterRef[] = (() => {
  const out: ChapterRef[] = [];
  const ratio = NT.length / PSALMS.length;
  let p = 0;
  NT.forEach((c, i) => {
    out.push(c);
    while (p < PSALMS.length && (i + 1) / ratio >= p + 1) out.push(PSALMS[p++]);
  });
  while (p < PSALMS.length) out.push(PSALMS[p++]);
  return out;
})();
const GOSPELS = chaptersOf(["MAT", "MRK", "LUK", "JHN"]);

export const PLANS: ReadingPlan[] = [
  {
    id: "bible-year",
    days: 365,
    name: { en: "Bible in a year", ta: "ஒரு வருடத்தில் முழு வேதாகமம்" },
    description: {
      en: "Old Testament plus New Testament & Psalms every day — the whole Bible in 365 days.",
      ta: "ஒவ்வொரு நாளும் பழைய ஏற்பாடு, புதிய ஏற்பாடு மற்றும் சங்கீதம் — 365 நாட்களில் முழு வேதாகமம்.",
    },
    portions: (day) => [
      { label: { en: "Old Testament", ta: "பழைய ஏற்பாடு" }, chapters: slice(OT_WITHOUT_PSALMS, 365, day) },
      { label: { en: "New Testament & Psalms", ta: "புதிய ஏற்பாடு & சங்கீதம்" }, chapters: slice(NT_AND_PSALMS, 365, day) },
    ],
  },
  {
    id: "nt-90",
    days: 90,
    name: { en: "New Testament in 90 days", ta: "90 நாட்களில் புதிய ஏற்பாடு" },
    description: { en: "About three chapters a day through the New Testament.", ta: "தினமும் சுமார் மூன்று அதிகாரங்கள் — புதிய ஏற்பாடு முழுவதும்." },
    portions: (day) => [{ label: { en: "New Testament", ta: "புதிய ஏற்பாடு" }, chapters: slice(NT, 90, day) }],
  },
  {
    id: "gospels-30",
    days: 30,
    name: { en: "The Gospels in 30 days", ta: "30 நாட்களில் நற்செய்திகள்" },
    description: { en: "Matthew, Mark, Luke and John in a month.", ta: "மத்தேயு, மாற்கு, லூக்கா, யோவான் — ஒரு மாதத்தில்." },
    portions: (day) => [{ label: { en: "Gospels", ta: "நற்செய்திகள்" }, chapters: slice(GOSPELS, 30, day) }],
  },
  {
    id: "psalms-proverbs-31",
    days: 31,
    name: { en: "Psalms & Proverbs in a month", ta: "ஒரு மாதத்தில் சங்கீதம் & நீதிமொழிகள்" },
    description: { en: "Five psalms and one proverb chapter each day.", ta: "தினமும் ஐந்து சங்கீதங்களும் ஒரு நீதிமொழிகள் அதிகாரமும்." },
    portions: (day) => [
      { label: { en: "Psalms", ta: "சங்கீதம்" }, chapters: slice(PSALMS, 31, day) },
      { label: { en: "Proverbs", ta: "நீதிமொழிகள்" }, chapters: [{ book: "PRO", chapter: day }] },
    ],
  },
];

export const PLAN_BY_ID = new Map(PLANS.map((p) => [p.id, p]));

/** Day number (1-based) of a plan started on `startedOn` (YYYY-MM-DD), relative to `today`. */
export function planDay(plan: ReadingPlan, startedOn: string, today: string): number {
  const start = new Date(`${startedOn}T00:00:00`);
  const now = new Date(`${today}T00:00:00`);
  const diff = Math.floor((now.getTime() - start.getTime()) / 86_400_000) + 1;
  return Math.min(Math.max(diff, 1), plan.days);
}

export function planChapters(plan: ReadingPlan, day: number): ChapterRef[] {
  return plan.portions(day).flatMap((p) => p.chapters);
}
