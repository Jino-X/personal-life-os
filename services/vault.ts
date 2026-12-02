import type { TypedSupabaseClient } from "@/lib/supabase/client";
import {
  decryptBytes,
  decryptJson,
  encryptBytes,
  encryptJson,
  fileAad,
  itemAad,
  type VaultKeyRecord,
} from "@/lib/crypto/vault-crypto";
import type { TablesUpdate, VaultCategory, VaultFileRow, VaultFolderRow, VaultItemRow, VaultItemType, VaultKeysRow } from "@/types/database";

type Client = TypedSupabaseClient;
export const VAULT_BUCKET = "vault";

/** Decrypted item payload. Everything user-authored lives here, encrypted at rest. */
export type VaultPayload = {
  title: string;
  body?: string;
  url?: string;
  tags?: string[];
  fields?: Array<{ label: string; value: string; secret?: boolean }>;
};

export type VaultFileMeta = { name: string; type: string; size: number };

export type VaultEntry = VaultItemRow & {
  payload: VaultPayload | null;
  files: Array<VaultFileRow & { meta: VaultFileMeta | null }>;
};

// ------------------------------------------------------------------- keys

export async function getVaultKeys(supabase: Client): Promise<VaultKeysRow | null> {
  const { data, error } = await supabase.from("vault_keys").select("*").maybeSingle();
  if (error) throw error;
  return data;
}

export async function saveVaultKeys(supabase: Client, userId: string, record: VaultKeyRecord): Promise<VaultKeysRow> {
  const { data, error } = await supabase.from("vault_keys").insert({ ...record, user_id: userId }).select("*").single();
  if (error) throw error;
  return data;
}

export async function updateVaultKeys(supabase: Client, patch: TablesUpdate<"vault_keys">): Promise<VaultKeysRow> {
  const { data, error } = await supabase.from("vault_keys").update(patch).not("id", "is", null).select("*").single();
  if (error) throw error;
  return data;
}

// ---------------------------------------------------------------- folders

export async function listVaultFolders(supabase: Client): Promise<VaultFolderRow[]> {
  const { data, error } = await supabase.from("vault_folders").select("*").order("name");
  if (error) throw error;
  return data;
}

export async function saveVaultFolder(supabase: Client, userId: string, name: string, color: string, id?: string) {
  const query = id
    ? supabase.from("vault_folders").update({ name, color }).eq("id", id)
    : supabase.from("vault_folders").insert({ user_id: userId, name, color });
  const { error } = await query;
  if (error) throw error;
}

export async function deleteVaultFolder(supabase: Client, id: string) {
  const { error } = await supabase.from("vault_folders").delete().eq("id", id);
  if (error) throw error;
}

// ------------------------------------------------------------------ items

export async function listVaultEntries(supabase: Client, key: CryptoKey, userId: string): Promise<VaultEntry[]> {
  const [{ data: items, error }, { data: files, error: filesError }] = await Promise.all([
    supabase.from("vault_items").select("*").order("created_at", { ascending: false }),
    supabase.from("vault_files").select("*"),
  ]);
  if (error) throw error;
  if (filesError) throw filesError;

  return Promise.all(
    items.map(async (item) => {
      const payload = await decryptJson<VaultPayload>(key, item.ciphertext, item.iv, itemAad(userId, item.id)).catch(() => null);
      const itemFiles = await Promise.all(
        files
          .filter((f) => f.item_id === item.id)
          .map(async (f) => ({
            ...f,
            meta: await decryptJson<VaultFileMeta>(key, f.encrypted_meta, f.meta_iv, fileAad(userId, f.id, "meta")).catch(() => null),
          })),
      );
      return { ...item, payload, files: itemFiles };
    }),
  );
}

/** Recent item metadata only (no decryption) — used by the dashboard when locked. */
export async function listRecentVaultItems(supabase: Client, limit = 5) {
  const { data, error } = await supabase
    .from("vault_items")
    .select("id, item_type, category, is_favorite, created_at, ciphertext, iv")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return data;
}

export async function saveVaultItem(
  supabase: Client,
  key: CryptoKey,
  userId: string,
  input: {
    id?: string;
    item_type: VaultItemType;
    category: VaultCategory;
    folder_id: string | null;
    is_favorite?: boolean;
    has_file?: boolean;
    payload: VaultPayload;
  },
): Promise<string> {
  const id = input.id ?? crypto.randomUUID();
  const { ciphertext, iv } = await encryptJson(key, input.payload, itemAad(userId, id));
  const row = {
    item_type: input.item_type,
    category: input.category,
    folder_id: input.folder_id,
    is_favorite: input.is_favorite ?? false,
    ciphertext,
    iv,
    ...(input.has_file !== undefined ? { has_file: input.has_file } : {}),
  };
  const { error } = input.id
    ? await supabase.from("vault_items").update(row).eq("id", id)
    : await supabase.from("vault_items").insert({ ...row, id, user_id: userId });
  if (error) throw error;
  return id;
}

export async function setVaultFavorite(supabase: Client, id: string, favorite: boolean) {
  const { error } = await supabase.from("vault_items").update({ is_favorite: favorite }).eq("id", id);
  if (error) throw error;
}

export async function touchVaultItem(supabase: Client, id: string) {
  await supabase.from("vault_items").update({ last_opened_at: new Date().toISOString() }).eq("id", id);
}

export async function deleteVaultItem(supabase: Client, entry: Pick<VaultEntry, "id" | "files">) {
  const paths = entry.files.map((f) => f.storage_path);
  if (paths.length) {
    const { error } = await supabase.storage.from(VAULT_BUCKET).remove(paths);
    if (error) throw error;
  }
  const { error } = await supabase.from("vault_items").delete().eq("id", entry.id);
  if (error) throw error;
}

// ------------------------------------------------------------------ files

/** Encrypts a file in the browser and uploads only ciphertext. */
export async function uploadVaultFile(supabase: Client, key: CryptoKey, userId: string, itemId: string, file: File) {
  const fileId = crypto.randomUUID();
  const path = `${userId}/${itemId}/${fileId}.bin`;
  const encrypted = await encryptBytes(key, await file.arrayBuffer(), fileAad(userId, fileId, "data"));
  const meta = await encryptJson(key, { name: file.name, type: file.type || "application/octet-stream", size: file.size } satisfies VaultFileMeta, fileAad(userId, fileId, "meta"));

  const { error: uploadError } = await supabase.storage
    .from(VAULT_BUCKET)
    .upload(path, new Blob([encrypted.data], { type: "application/octet-stream" }), {
      contentType: "application/octet-stream",
      upsert: false,
      cacheControl: "no-store",
    });
  if (uploadError) throw uploadError;

  const { error } = await supabase.from("vault_files").insert({
    id: fileId,
    user_id: userId,
    item_id: itemId,
    storage_path: path,
    iv: encrypted.iv,
    encrypted_meta: meta.ciphertext,
    meta_iv: meta.iv,
    size_bytes: encrypted.data.byteLength,
  });
  if (error) {
    await supabase.storage.from(VAULT_BUCKET).remove([path]);
    throw error;
  }
}

/** Downloads ciphertext through a 60-second signed URL and decrypts it locally. */
export async function downloadVaultFile(
  supabase: Client,
  key: CryptoKey,
  userId: string,
  file: VaultFileRow & { meta: VaultFileMeta | null },
): Promise<Blob> {
  const { data, error } = await supabase.storage.from(VAULT_BUCKET).createSignedUrl(file.storage_path, 60);
  if (error) throw error;
  const response = await fetch(data.signedUrl, { cache: "no-store", credentials: "omit" });
  if (!response.ok) throw new Error(`Download failed (${response.status})`);
  const plain = await decryptBytes(key, await response.arrayBuffer(), file.iv, fileAad(userId, file.id, "data"));
  return new Blob([plain], { type: file.meta?.type ?? "application/octet-stream" });
}

export async function deleteVaultFile(supabase: Client, file: VaultFileRow) {
  await supabase.storage.from(VAULT_BUCKET).remove([file.storage_path]);
  const { error } = await supabase.from("vault_files").delete().eq("id", file.id);
  if (error) throw error;
}
