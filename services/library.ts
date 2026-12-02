import type { TypedSupabaseClient } from "@/lib/supabase/client";
import { safeFileName } from "@/lib/files";
import type {
  ReadingStatus,
  StudyAnnotationRow,
  StudyCollectionRow,
  StudyFolderRow,
  StudyMaterialRow,
  StudyMaterialType,
  StudySearchHit,
  StudyTagRow,
  TablesInsert,
  TablesUpdate,
} from "@/types/database";

type Client = TypedSupabaseClient;
export const LIBRARY_BUCKET = "library";

export type MaterialWithTags = Omit<StudyMaterialRow, "embedding"> & { study_material_tags: Array<{ tag_id: string }> };

export type MaterialFilters = {
  type?: StudyMaterialType | "all";
  status?: ReadingStatus | "all";
  folderId?: string | null;
  collectionId?: string | null;
  tagId?: string | null;
  favorites?: boolean;
};

const MATERIAL_COLUMNS =
  "id, user_id, folder_id, collection_id, material_type, title, url, youtube_id, content, notes, file_path, file_mime, file_size, reading_status, progress, is_favorite, ai_summary, summary_model, summary_generated_at, last_opened_at, embedding_model, created_at, updated_at, study_material_tags(tag_id)";

export async function listMaterials(supabase: Client, filters: MaterialFilters, ids?: string[]): Promise<MaterialWithTags[]> {
  let query = supabase.from("study_materials").select(MATERIAL_COLUMNS).order("updated_at", { ascending: false }).limit(300);
  if (filters.type && filters.type !== "all") query = query.eq("material_type", filters.type);
  if (filters.status && filters.status !== "all") query = query.eq("reading_status", filters.status);
  else query = query.neq("reading_status", "archived");
  if (filters.folderId) query = query.eq("folder_id", filters.folderId);
  if (filters.collectionId) query = query.eq("collection_id", filters.collectionId);
  if (filters.favorites) query = query.eq("is_favorite", true);
  if (ids) query = query.in("id", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]);
  const { data, error } = await query;
  if (error) throw error;
  const rows = data as unknown as MaterialWithTags[];
  return filters.tagId ? rows.filter((m) => m.study_material_tags.some((t) => t.tag_id === filters.tagId)) : rows;
}

export async function searchMaterials(supabase: Client, q: string): Promise<StudySearchHit[]> {
  const { data, error } = await supabase.rpc("search_study_materials", { p_query: q.slice(0, 200), p_limit: 100 });
  if (error) throw error;
  return data;
}

export async function getMaterial(supabase: Client, id: string): Promise<MaterialWithTags> {
  const { data, error } = await supabase.from("study_materials").select(MATERIAL_COLUMNS).eq("id", id).single();
  if (error) throw error;
  return data as unknown as MaterialWithTags;
}

export async function listRecentMaterials(supabase: Client, limit = 5) {
  const { data, error } = await supabase
    .from("study_materials")
    .select("id, title, material_type, reading_status, created_at, youtube_id")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return data;
}

export async function createMaterial(supabase: Client, input: TablesInsert<"study_materials">): Promise<StudyMaterialRow> {
  const { data, error } = await supabase.from("study_materials").insert(input).select("*").single();
  if (error) throw error;
  return data;
}

export async function updateMaterial(supabase: Client, id: string, patch: TablesUpdate<"study_materials">) {
  const { error } = await supabase.from("study_materials").update(patch).eq("id", id);
  if (error) throw error;
}

export async function deleteMaterial(supabase: Client, material: Pick<StudyMaterialRow, "id" | "file_path">) {
  if (material.file_path) await supabase.storage.from(LIBRARY_BUCKET).remove([material.file_path]);
  const { error } = await supabase.from("study_materials").delete().eq("id", material.id);
  if (error) throw error;
}

export async function uploadLibraryFile(supabase: Client, userId: string, materialId: string, file: File): Promise<string> {
  const path = `${userId}/${materialId}/${safeFileName(file.name, "file")}`;
  const { error } = await supabase.storage.from(LIBRARY_BUCKET).upload(path, file, {
    contentType: file.type,
    upsert: true,
    cacheControl: "private, max-age=0",
  });
  if (error) throw error;
  return path;
}

export async function libraryFileUrl(supabase: Client, path: string, download = false): Promise<string> {
  const { data, error } = await supabase.storage.from(LIBRARY_BUCKET).createSignedUrl(path, 600, download ? { download: true } : undefined);
  if (error) throw error;
  return data.signedUrl;
}

// --------------------------------------------- folders / collections / tags

export async function listFolders(supabase: Client): Promise<StudyFolderRow[]> {
  const { data, error } = await supabase.from("study_folders").select("*").order("name");
  if (error) throw error;
  return data;
}

export async function listCollections(supabase: Client): Promise<StudyCollectionRow[]> {
  const { data, error } = await supabase.from("study_collections").select("*").order("name");
  if (error) throw error;
  return data;
}

export async function listTags(supabase: Client): Promise<StudyTagRow[]> {
  const { data, error } = await supabase.from("study_tags").select("*").order("name");
  if (error) throw error;
  return data;
}

export async function saveFolder(supabase: Client, userId: string, input: { id?: string; name: string; color?: string }) {
  const { error } = input.id
    ? await supabase.from("study_folders").update({ name: input.name, color: input.color }).eq("id", input.id)
    : await supabase.from("study_folders").insert({ user_id: userId, name: input.name, color: input.color });
  if (error) throw error;
}

export async function deleteFolder(supabase: Client, id: string) {
  const { error } = await supabase.from("study_folders").delete().eq("id", id);
  if (error) throw error;
}

export async function saveCollection(supabase: Client, userId: string, input: { id?: string; name: string; description?: string | null; color?: string }) {
  const { error } = input.id
    ? await supabase.from("study_collections").update({ name: input.name, description: input.description, color: input.color }).eq("id", input.id)
    : await supabase.from("study_collections").insert({ user_id: userId, name: input.name, description: input.description, color: input.color });
  if (error) throw error;
}

export async function deleteCollection(supabase: Client, id: string) {
  const { error } = await supabase.from("study_collections").delete().eq("id", id);
  if (error) throw error;
}

/** Ensures tags exist (case-insensitive) and replaces the material's tag set. */
export async function setMaterialTags(supabase: Client, userId: string, materialId: string, names: string[]) {
  const wanted = Array.from(new Set(names.map((n) => n.trim()).filter(Boolean))).slice(0, 20);
  const existing = await listTags(supabase);
  const byName = new Map(existing.map((t) => [t.name.toLowerCase(), t]));
  const missing = wanted.filter((n) => !byName.has(n.toLowerCase()));
  if (missing.length) {
    const { data, error } = await supabase
      .from("study_tags")
      .insert(missing.map((name) => ({ user_id: userId, name })))
      .select("*");
    if (error) throw error;
    for (const tag of data) byName.set(tag.name.toLowerCase(), tag);
  }
  const tagIds = wanted.map((n) => byName.get(n.toLowerCase())!.id);
  const { error: delError } = await supabase.from("study_material_tags").delete().eq("material_id", materialId);
  if (delError) throw delError;
  if (tagIds.length) {
    const { error } = await supabase
      .from("study_material_tags")
      .insert(tagIds.map((tag_id) => ({ user_id: userId, material_id: materialId, tag_id })));
    if (error) throw error;
  }
}

export async function deleteTag(supabase: Client, id: string) {
  const { error } = await supabase.from("study_tags").delete().eq("id", id);
  if (error) throw error;
}

// ------------------------------------------------------------- annotations

export async function listAnnotations(supabase: Client, materialId: string): Promise<StudyAnnotationRow[]> {
  const { data, error } = await supabase.from("study_annotations").select("*").eq("material_id", materialId).order("created_at");
  if (error) throw error;
  return data;
}

export async function addAnnotation(supabase: Client, input: TablesInsert<"study_annotations">) {
  const { error } = await supabase.from("study_annotations").insert(input);
  if (error) throw error;
}

export async function deleteAnnotation(supabase: Client, id: string) {
  const { error } = await supabase.from("study_annotations").delete().eq("id", id);
  if (error) throw error;
}

// ------------------------------------------------------------------ helpers

export function youtubeId(url: string): string | null {
  try {
    const u = new URL(url);
    if (u.hostname === "youtu.be") return /^[\w-]{11}$/.test(u.pathname.slice(1)) ? u.pathname.slice(1) : null;
    if (/(^|\.)youtube(-nocookie)?\.com$/.test(u.hostname)) {
      const v = u.searchParams.get("v");
      if (v && /^[\w-]{11}$/.test(v)) return v;
      const m = /\/(?:embed|shorts|live|v)\/([\w-]{11})/.exec(u.pathname);
      if (m) return m[1];
    }
  } catch {
    /* not a URL */
  }
  return null;
}
