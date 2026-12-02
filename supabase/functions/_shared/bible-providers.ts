/**
 * Bible providers: fetch + normalise chapters, books and translations from
 * the Free Use Bible API (bible.helloao.org) and, optionally, API.Bible.
 */
import { optionalEnv } from "./env.ts";
import { HttpError } from "./http.ts";

export type Lang = "en" | "ta";
export type Translation = { id: string; name: string; englishName: string; language: Lang; licenseUrl: string | null; website: string | null; provider: "helloao" | "apibible" };
export type Book = { id: string; name: string; chapters: number };
export type Chapter = {
  translation: { id: string; name: string; language: Lang };
  book: { id: string; name: string };
  chapter: number;
  verses: Array<{ number: number; text: string }>;
  headings: Array<{ beforeVerse: number; text: string }>;
  previous: { book: string; chapter: number } | null;
  next: { book: string; chapter: number } | null;
  copyright: string | null;
};

const HELLOAO = "https://bible.helloao.org/api";
const APIBIBLE = optionalEnv("API_BIBLE_URL") ?? "https://api.scripture.api.bible/v1";

const LANG_MAP: Record<string, Lang> = { eng: "en", tam: "ta" };

async function getJson<T>(url: string, headers: Record<string, string> = {}): Promise<T> {
  const response = await fetch(url, { headers: { Accept: "application/json", ...headers }, signal: AbortSignal.timeout(15_000) });
  if (response.status === 404) throw new HttpError(404, "Not found in this translation");
  if (!response.ok) throw new HttpError(502, `Bible provider error (${response.status})`);
  return (await response.json()) as T;
}

// ------------------------------------------------------------------ helloao

type HelloTranslation = { id: string; name: string; englishName?: string; language: string; licenseUrl?: string; website?: string };

export async function helloTranslations(): Promise<Translation[]> {
  const data = await getJson<{ translations: HelloTranslation[] }>(`${HELLOAO}/available_translations.json`);
  return data.translations
    .filter((t) => LANG_MAP[t.language])
    .map((t) => ({
      id: t.id,
      name: t.name,
      englishName: t.englishName ?? t.name,
      language: LANG_MAP[t.language],
      licenseUrl: t.licenseUrl ?? null,
      website: t.website ?? null,
      provider: "helloao" as const,
    }));
}

export async function helloBooks(translation: string): Promise<Book[]> {
  const data = await getJson<{ books: Array<{ id: string; name?: string; commonName?: string; numberOfChapters: number }> }>(
    `${HELLOAO}/${encodeURIComponent(translation)}/books.json`,
  );
  return data.books.map((b) => ({ id: b.id, name: b.name ?? b.commonName ?? b.id, chapters: b.numberOfChapters }));
}

type HelloContent = string | { text?: string; lineBreak?: boolean; noteId?: number; heading?: string };
type HelloChapter = {
  translation: { id: string; name: string; language: string };
  book: { id: string; name?: string; commonName?: string };
  nextChapterApiLink?: string | null;
  previousChapterApiLink?: string | null;
  chapter: { number: number; content: Array<{ type: string; number?: number; content?: HelloContent[] }> };
};

/**
 * Joins verse fragments. In the Tamil IRV footnote markers often sit
 * mid-word, so Tamil text on both sides of a marker is joined without a
 * space; everything else is joined with a single space.
 */
export function joinVerse(content: HelloContent[]): string {
  let out = "";
  let afterNote = false;
  for (const c of content) {
    if (typeof c === "object" && c !== null && "noteId" in c) {
      afterNote = true;
      continue;
    }
    if (typeof c === "object" && c !== null && c.lineBreak) {
      out += " ";
      afterNote = false;
      continue;
    }
    const piece = (typeof c === "string" ? c : (c.text ?? c.heading ?? "")).trim();
    if (!piece) continue;
    // Tamil footnote markers usually split a word; Latin-script ones sit between words.
    const glue = !out || /\s$/.test(out) ? "" : afterNote && /[\u0B80-\u0BFF]$/.test(out) && /^[\u0B80-\u0BFF]/.test(piece) ? "" : " ";
    out += glue + piece;
    afterNote = false;
  }
  return out.replace(/\s+/g, " ").trim();
}

function linkToRef(link: string | null | undefined): { book: string; chapter: number } | null {
  const m = link ? /\/([1-3A-Z]{3})\/(\d+)\.json$/.exec(link) : null;
  return m ? { book: m[1], chapter: Number(m[2]) } : null;
}

export async function helloChapter(translation: string, book: string, chapter: number): Promise<Chapter> {
  const data = await getJson<HelloChapter>(`${HELLOAO}/${encodeURIComponent(translation)}/${book}/${chapter}.json`);
  const verses: Chapter["verses"] = [];
  const headings: Chapter["headings"] = [];
  for (const block of data.chapter.content) {
    if (block.type === "heading") {
      headings.push({ beforeVerse: (verses.at(-1)?.number ?? 0) + 1, text: (block.content ?? []).map((c) => (typeof c === "string" ? c : (c.text ?? ""))).join(" ").trim() });
    } else if (block.type === "verse" && block.number) {
      const textValue = joinVerse(block.content ?? []);
      if (textValue) verses.push({ number: block.number, text: textValue });
    }
  }
  return {
    translation: { id: data.translation.id, name: data.translation.name, language: LANG_MAP[data.translation.language] ?? "en" },
    book: { id: data.book.id, name: data.book.name ?? data.book.commonName ?? data.book.id },
    chapter: data.chapter.number,
    verses,
    headings,
    previous: linkToRef(data.previousChapterApiLink),
    next: linkToRef(data.nextChapterApiLink),
    copyright: null,
  };
}

// ----------------------------------------------------------------- API.Bible

function apiBibleHeaders(): Record<string, string> {
  const key = optionalEnv("API_BIBLE_KEY");
  if (!key) throw new HttpError(404, "Translation not available");
  return { "api-key": key };
}

export async function apiTranslations(): Promise<Translation[]> {
  if (!optionalEnv("API_BIBLE_KEY")) return [];
  const results: Translation[] = [];
  for (const lang of ["tam", "eng"]) {
    const data = await getJson<{ data: Array<{ id: string; name: string; nameLocal?: string; language: { id: string }; info?: string }> }>(
      `${APIBIBLE}/bibles?language=${lang}`,
      apiBibleHeaders(),
    ).catch(() => ({ data: [] }));
    for (const b of data.data) {
      results.push({ id: `abs:${b.id}`, name: b.nameLocal || b.name, englishName: b.name, language: LANG_MAP[b.language.id] ?? "en", licenseUrl: null, website: "https://scripture.api.bible", provider: "apibible" });
    }
  }
  return results;
}

export async function apiBooks(bibleId: string): Promise<Book[]> {
  const data = await getJson<{ data: Array<{ id: string; name: string; chapters?: Array<{ number: string }> }> }>(
    `${APIBIBLE}/bibles/${encodeURIComponent(bibleId)}/books?include-chapters=true`,
    apiBibleHeaders(),
  );
  return data.data.map((b) => ({ id: b.id, name: b.name, chapters: (b.chapters ?? []).filter((c) => /^\d+$/.test(c.number)).length }));
}

type ApiNode = { type?: string; name?: string; text?: string; attrs?: Record<string, string>; items?: ApiNode[] };

export async function apiChapter(bibleId: string, book: string, chapter: number): Promise<Chapter> {
  const params = "content-type=json&include-notes=false&include-titles=true&include-chapter-numbers=false&include-verse-numbers=true&include-verse-spans=false";
  const { data } = await getJson<{
    data: { bibleId: string; bookId: string; number: string; content: ApiNode[]; copyright?: string; next?: { bookId: string; number: string }; previous?: { bookId: string; number: string }; reference?: string };
  }>(`${APIBIBLE}/bibles/${encodeURIComponent(bibleId)}/chapters/${book}.${chapter}?${params}`, apiBibleHeaders());

  const byVerse = new Map<number, string>();
  const headings: Chapter["headings"] = [];
  let lastVerse = 0;
  const walk = (node: ApiNode, inHeading: boolean) => {
    const heading = inHeading || /^(s\d?|ms\d?|mr|d)$/.test(node.attrs?.style ?? "");
    if (node.type === "text" && node.text) {
      const verseId = node.attrs?.verseId;
      const n = verseId ? Number(verseId.split(".").pop()) : null;
      if (heading && !n) headings.push({ beforeVerse: lastVerse + 1, text: node.text.trim() });
      else if (n) {
        lastVerse = n;
        byVerse.set(n, `${byVerse.get(n) ?? ""} ${node.text}`.replace(/\s+/g, " ").trim());
      }
    }
    for (const child of node.items ?? []) walk(child, heading);
  };
  for (const node of data.content) walk(node, false);

  const num = (s?: string) => (s && /^\d+$/.test(s) ? Number(s) : null);
  return {
    translation: { id: `abs:${bibleId}`, name: bibleId, language: "ta" },
    book: { id: data.bookId, name: data.reference?.replace(/\s+\d+$/, "") ?? data.bookId },
    chapter,
    verses: [...byVerse.entries()].sort((a, b) => a[0] - b[0]).map(([number, text]) => ({ number, text })),
    headings,
    previous: data.previous && num(data.previous.number) ? { book: data.previous.bookId, chapter: num(data.previous.number)! } : null,
    next: data.next && num(data.next.number) ? { book: data.next.bookId, chapter: num(data.next.number)! } : null,
    copyright: data.copyright ?? null,
  };
}
