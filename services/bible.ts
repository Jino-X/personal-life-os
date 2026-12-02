import type { TypedSupabaseClient } from "@/lib/supabase/client";
import { functionsUrl } from "@/lib/env";
import type { BibleFavoriteRow, BibleNoteRow, BibleReadingRow, BibleStreak, ContentLanguage, PrayerJournalRow, TablesInsert, TablesUpdate } from "@/types/database";

type Client = TypedSupabaseClient;

export type BibleTranslation = {
  id: string;
  name: string;
  englishName: string;
  language: ContentLanguage;
  licenseUrl: string | null;
  website: string | null;
  provider: "helloao" | "apibible";
};

export type BibleChapter = {
  translation: { id: string; name: string; language: ContentLanguage };
  book: { id: string; name: string };
  chapter: number;
  verses: Array<{ number: number; text: string }>;
  headings: Array<{ beforeVerse: number; text: string }>;
  previous: { book: string; chapter: number } | null;
  next: { book: string; chapter: number } | null;
  copyright: string | null;
};

async function callBible<T>(supabase: Client, params: Record<string, string | number>): Promise<T> {
  const { data } = await supabase.auth.getSession();
  const response = await fetch(functionsUrl("bible"), {
    method: "POST",
    headers: { Authorization: `Bearer ${data.session?.access_token ?? ""}`, "Content-Type": "application/json" },
    body: JSON.stringify(params),
  });
  const body = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) throw new Error(body.error ?? `Bible service error (${response.status})`);
  return body;
}

export async function listTranslations(supabase: Client): Promise<BibleTranslation[]> {
  return (await callBible<{ translations: BibleTranslation[] }>(supabase, { action: "translations" })).translations;
}

export async function getChapter(supabase: Client, translation: string, book: string, chapter: number): Promise<BibleChapter> {
  return callBible<BibleChapter>(supabase, { action: "chapter", translation, book, chapter });
}

// --------------------------------------------------------------- readings

export async function recordReadings(
  supabase: Client,
  userId: string,
  rows: Array<Omit<TablesInsert<"bible_readings">, "user_id">>,
) {
  const { error } = await supabase
    .from("bible_readings")
    .upsert(rows.map((r) => ({ ...r, user_id: userId })), { onConflict: "user_id,book_id,chapter,read_on", ignoreDuplicates: true });
  if (error) throw error;
}

export async function listReadings(supabase: Client, options: { planId?: string; limit?: number; since?: string } = {}): Promise<BibleReadingRow[]> {
  let query = supabase.from("bible_readings").select("*").order("read_on", { ascending: false }).order("created_at", { ascending: false });
  if (options.planId) query = query.eq("plan_id", options.planId);
  if (options.since) query = query.gte("read_on", options.since);
  const { data, error } = await query.limit(options.limit ?? 1000);
  if (error) throw error;
  return data;
}

export async function getStreak(supabase: Client, today: string): Promise<BibleStreak> {
  const { data, error } = await supabase.rpc("bible_streak", { p_today: today });
  if (error) throw error;
  return data[0] ?? { current_streak: 0, longest_streak: 0, total_days: 0, read_today: false };
}

// -------------------------------------------------------- favorites/notes

export async function listFavorites(supabase: Client): Promise<BibleFavoriteRow[]> {
  const { data, error } = await supabase.from("bible_favorites").select("*").order("created_at", { ascending: false });
  if (error) throw error;
  return data;
}

export async function saveFavorite(supabase: Client, input: TablesInsert<"bible_favorites">) {
  const { error } = await supabase.from("bible_favorites").upsert(input, { onConflict: "user_id,translation_id,book_id,chapter,verse_start" });
  if (error) throw error;
}

export async function updateFavorite(supabase: Client, id: string, patch: TablesUpdate<"bible_favorites">) {
  const { error } = await supabase.from("bible_favorites").update(patch).eq("id", id);
  if (error) throw error;
}

export async function deleteFavorite(supabase: Client, id: string) {
  const { error } = await supabase.from("bible_favorites").delete().eq("id", id);
  if (error) throw error;
}

export async function listNotes(supabase: Client): Promise<BibleNoteRow[]> {
  const { data, error } = await supabase.from("bible_notes").select("*").order("updated_at", { ascending: false });
  if (error) throw error;
  return data;
}

export async function saveNote(supabase: Client, input: TablesInsert<"bible_notes">, id?: string) {
  const { error } = id ? await supabase.from("bible_notes").update(input).eq("id", id) : await supabase.from("bible_notes").insert(input);
  if (error) throw error;
}

export async function deleteNote(supabase: Client, id: string) {
  const { error } = await supabase.from("bible_notes").delete().eq("id", id);
  if (error) throw error;
}

// ---------------------------------------------------------- prayer journal

export async function listPrayers(supabase: Client): Promise<PrayerJournalRow[]> {
  const { data, error } = await supabase.from("prayer_journal").select("*").order("status").order("updated_at", { ascending: false });
  if (error) throw error;
  return data;
}

export async function savePrayer(supabase: Client, input: TablesInsert<"prayer_journal">, id?: string) {
  const { error } = id ? await supabase.from("prayer_journal").update(input).eq("id", id) : await supabase.from("prayer_journal").insert(input);
  if (error) throw error;
}

export async function markPrayed(supabase: Client, prayer: PrayerJournalRow) {
  const { error } = await supabase
    .from("prayer_journal")
    .update({ prayed_count: prayer.prayed_count + 1, last_prayed_at: new Date().toISOString() })
    .eq("id", prayer.id);
  if (error) throw error;
}

export async function deletePrayer(supabase: Client, id: string) {
  const { error } = await supabase.from("prayer_journal").delete().eq("id", id);
  if (error) throw error;
}
