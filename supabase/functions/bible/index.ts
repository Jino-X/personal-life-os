/**
 * bible — cached proxy for Bible text in English and Tamil.
 *
 * Provider 1 (default, no key): the Free Use Bible API (bible.helloao.org),
 * which serves public-domain and openly licensed translations, including the
 * Tamil Indian Revised Version (tam_irv) and Tamil Contemporary (tam_tcv).
 * Provider 2 (optional): API.Bible, enabled when API_BIBLE_KEY is set, for
 * additional licensed translations. Its key stays server-side.
 *
 * Responses are normalised to one shape and cached in public.bible_cache.
 * Only signed-in users can call this function (no open proxy).
 */
import { adminClient, requireUser } from "../_shared/auth.ts";
import { handle, HttpError, json } from "../_shared/http.ts";
import { apiBooks, apiChapter, apiTranslations, helloBooks, helloChapter, helloTranslations } from "../_shared/bible-providers.ts";

const DAY = 86_400_000;

async function cached<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
  const db = adminClient();
  const { data } = await db.from("bible_cache").select("payload, fetched_at").eq("cache_key", key).maybeSingle();
  if (data && Date.now() - new Date(data.fetched_at).getTime() < ttlMs) return data.payload as T;
  try {
    const fresh = await load();
    await db.from("bible_cache").upsert({ cache_key: key, payload: fresh, fetched_at: new Date().toISOString() });
    return fresh;
  } catch (error) {
    if (data) return data.payload as T; // serve stale on upstream failure
    throw error;
  }
}

// ------------------------------------------------------------------- router

Deno.serve(
  handle(async (req) => {
    await requireUser(req);
    const url = new URL(req.url);
    const params = req.method === "POST" ? ((await req.json().catch(() => ({}))) as Record<string, string>) : Object.fromEntries(url.searchParams);
    const action = params.action;
    const translation = String(params.translation ?? "");
    if (translation && !/^[A-Za-z0-9_:.-]{1,64}$/.test(translation)) throw new HttpError(400, "Invalid translation");

    if (action === "translations") {
      const list = await cached("translations:v1", 7 * DAY, async () => {
        const [hello, api] = await Promise.allSettled([helloTranslations(), apiTranslations()]);
        return [...(hello.status === "fulfilled" ? hello.value : []), ...(api.status === "fulfilled" ? api.value : [])];
      });
      return json({ translations: list }, 200, { "Cache-Control": "private, max-age=3600" });
    }

    if (action === "books") {
      if (!translation) throw new HttpError(400, "translation is required");
      const books = await cached(`books:${translation}`, 30 * DAY, () =>
        translation.startsWith("abs:") ? apiBooks(translation.slice(4)) : helloBooks(translation),
      );
      return json({ books }, 200, { "Cache-Control": "private, max-age=86400" });
    }

    if (action === "chapter") {
      const book = String(params.book ?? "");
      const chapter = Number(params.chapter);
      if (!translation || !/^[1-3A-Z]{3}$/.test(book) || !Number.isInteger(chapter) || chapter < 1 || chapter > 150) {
        throw new HttpError(400, "translation, book (e.g. JHN) and chapter are required");
      }
      const data = await cached(`chapter:${translation}:${book}:${chapter}`, 90 * DAY, () =>
        translation.startsWith("abs:") ? apiChapter(translation.slice(4), book, chapter) : helloChapter(translation, book, chapter),
      );
      return json(data, 200, { "Cache-Control": "private, max-age=86400" });
    }

    throw new HttpError(400, "Unknown action");
  }),
);
