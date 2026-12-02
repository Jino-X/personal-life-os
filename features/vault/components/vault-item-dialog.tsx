"use client";

import { useEffect, useRef, useState } from "react";
import { Copy, Download, Eye, EyeOff, FileUp, Loader2, Paperclip, Plus, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Field } from "@/components/shared/field";
import { useVaultFolders, refreshVault } from "@/features/vault/hooks";
import { getSupabase } from "@/lib/supabase/client";
import { toErrorMessage } from "@/lib/errors";
import { MB } from "@/lib/files";
import { formatBytes } from "@/lib/format";
import { deleteVaultFile, downloadVaultFile, saveVaultItem, uploadVaultFile, type VaultEntry, type VaultPayload } from "@/services/vault";
import { useVaultStore } from "@/stores/vault-store";
import { VAULT_CATEGORIES, type VaultCategory, type VaultItemType } from "@/types/database";

export const VAULT_TYPE_LABELS: Record<VaultItemType, string> = {
  note: "Secure note",
  personal_info: "Personal info",
  link: "Website link",
  image: "Image",
  pdf: "PDF",
  audio: "Audio",
  video: "Video",
  document: "Document",
};

const FILE_TYPES: VaultItemType[] = ["image", "pdf", "audio", "video", "document"];
const MAX_FILE = 50 * MB;

function typeForFile(file: File): VaultItemType {
  if (file.type.startsWith("image/")) return "image";
  if (file.type === "application/pdf") return "pdf";
  if (file.type.startsWith("audio/")) return "audio";
  if (file.type.startsWith("video/")) return "video";
  return "document";
}

type Draft = {
  itemType: VaultItemType;
  category: VaultCategory;
  folderId: string | null;
  favorite: boolean;
  title: string;
  body: string;
  url: string;
  tags: string;
  fields: Array<{ label: string; value: string; secret: boolean }>;
};

function draftFrom(entry: VaultEntry | null, type: VaultItemType, defaults?: { title?: string; body?: string }): Draft {
  return {
    itemType: entry?.item_type ?? type,
    category: entry?.category ?? (type === "personal_info" ? "identity" : "general"),
    folderId: entry?.folder_id ?? null,
    favorite: entry?.is_favorite ?? false,
    title: entry?.payload?.title ?? defaults?.title ?? "",
    body: entry?.payload?.body ?? defaults?.body ?? "",
    url: entry?.payload?.url ?? "",
    tags: entry?.payload?.tags?.join(", ") ?? "",
    fields: entry?.payload?.fields?.map((f) => ({ ...f, secret: Boolean(f.secret) })) ??
      (type === "personal_info" ? [{ label: "Number", value: "", secret: true }] : []),
  };
}

export function VaultItemDialog({
  open,
  entry,
  newType,
  defaults,
  onOpenChange,
}: {
  open: boolean;
  entry: VaultEntry | null;
  newType: VaultItemType;
  defaults?: { title?: string; body?: string };
  onOpenChange: (open: boolean) => void;
}) {
  const key = useVaultStore((s) => s.key);
  const userId = useVaultStore((s) => s.userId);
  const { data: folders = [] } = useVaultFolders();
  const [draft, setDraft] = useState<Draft>(() => draftFrom(entry, newType, defaults));
  const [pending, setPending] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      queueMicrotask(() => {
        setDraft(draftFrom(entry, newType, defaults));
        setPending([]);
      });
    }
  }, [open, entry, newType, defaults]);

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft((d) => ({ ...d, [k]: v }));
  const isFileType = FILE_TYPES.includes(draft.itemType);

  const addFiles = (files: FileList | null) => {
    const list = Array.from(files ?? []);
    const tooBig = list.find((f) => f.size > MAX_FILE);
    if (tooBig) {
      toast.error(`${tooBig.name} is larger than 50 MB.`);
      return;
    }
    setPending((p) => [...p, ...list].slice(0, 10));
    if (list[0] && !entry) {
      setDraft((d) => ({ ...d, itemType: typeForFile(list[0]), title: d.title || list[0].name.replace(/\.[^.]+$/, "") }));
    }
  };

  const save = async () => {
    if (!key || !userId) return;
    if (!draft.title.trim()) return toast.error("Give it a title.");
    if (draft.itemType === "link" && draft.url && !/^https?:\/\//i.test(draft.url)) return toast.error("Links must start with http:// or https://");
    if (isFileType && !entry && pending.length === 0) return toast.error("Add at least one file.");
    setBusy(true);
    try {
      const payload: VaultPayload = {
        title: draft.title.trim().slice(0, 300),
        body: draft.body.trim() || undefined,
        url: draft.itemType === "link" ? draft.url.trim() || undefined : undefined,
        tags: draft.tags.split(",").map((t) => t.trim()).filter(Boolean).slice(0, 20),
        fields: draft.itemType === "personal_info" ? draft.fields.filter((f) => f.label.trim() || f.value.trim()) : undefined,
      };
      const supabase = getSupabase();
      const id = await saveVaultItem(supabase, key, userId, {
        id: entry?.id,
        item_type: draft.itemType,
        category: draft.category,
        folder_id: draft.folderId,
        is_favorite: draft.favorite,
        has_file: (entry?.files.length ?? 0) + pending.length > 0,
        payload,
      });
      for (const file of pending) await uploadVaultFile(supabase, key, userId, id, file);
      await refreshVault();
      toast.success(entry ? "Saved — encrypted on this device" : "Added to your vault — encrypted on this device");
      onOpenChange(false);
    } catch (error) {
      toast.error(toErrorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[94dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{entry ? draft.title || "Vault item" : `New ${VAULT_TYPE_LABELS[draft.itemType].toLowerCase()}`}</DialogTitle>
          <DialogDescription>Everything you enter here is encrypted before it leaves this device.</DialogDescription>
        </DialogHeader>

        <div className="grid gap-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <Field id="vault-type" label="Type">
              <Select value={draft.itemType} onValueChange={(v) => set("itemType", v as VaultItemType)} disabled={Boolean(entry)}>
                <SelectTrigger id="vault-type" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(VAULT_TYPE_LABELS).map(([value, label]) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field id="vault-category" label="Category">
              <Select value={draft.category} onValueChange={(v) => set("category", v as VaultCategory)}>
                <SelectTrigger id="vault-category" className="w-full capitalize">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {VAULT_CATEGORIES.map((c) => (
                    <SelectItem key={c} value={c} className="capitalize">
                      {c}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field id="vault-folder" label="Folder">
              <Select value={draft.folderId ?? "none"} onValueChange={(v) => set("folderId", v === "none" ? null : v)}>
                <SelectTrigger id="vault-folder" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">No folder</SelectItem>
                  {folders.map((f) => (
                    <SelectItem key={f.id} value={f.id}>
                      {f.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </div>

          <Field id="vault-title" label="Title">
            <Input id="vault-title" value={draft.title} onChange={(e) => set("title", e.target.value)} autoComplete="off" />
          </Field>

          {draft.itemType === "link" && (
            <Field id="vault-url" label="Website URL">
              <Input id="vault-url" type="url" inputMode="url" placeholder="https://" value={draft.url} onChange={(e) => set("url", e.target.value)} />
            </Field>
          )}

          {draft.itemType === "personal_info" && (
            <div className="space-y-2">
              <p className="text-xs font-medium text-muted-foreground">Fields</p>
              {draft.fields.map((field, i) => (
                <div key={i} className="flex items-center gap-2">
                  <Input
                    aria-label="Field label"
                    placeholder="Label"
                    value={field.label}
                    className="w-36"
                    onChange={(e) => set("fields", draft.fields.map((f, j) => (j === i ? { ...f, label: e.target.value } : f)))}
                  />
                  <SecretInput
                    value={field.value}
                    secret={field.secret}
                    onChange={(value) => set("fields", draft.fields.map((f, j) => (j === i ? { ...f, value } : f)))}
                  />
                  <Switch
                    checked={field.secret}
                    aria-label="Hide value"
                    onCheckedChange={(secret) => set("fields", draft.fields.map((f, j) => (j === i ? { ...f, secret } : f)))}
                  />
                  <Button variant="ghost" size="icon-sm" aria-label="Remove field" onClick={() => set("fields", draft.fields.filter((_, j) => j !== i))}>
                    <X />
                  </Button>
                </div>
              ))}
              <Button variant="outline" size="sm" onClick={() => set("fields", [...draft.fields, { label: "", value: "", secret: false }])}>
                <Plus /> Add field
              </Button>
            </div>
          )}

          <Field id="vault-body" label={draft.itemType === "note" ? "Note" : "Notes"}>
            <Textarea id="vault-body" rows={draft.itemType === "note" ? 8 : 3} value={draft.body} onChange={(e) => set("body", e.target.value)} />
          </Field>

          {(isFileType || (entry?.files.length ?? 0) > 0) && (
            <div className="space-y-2">
              <p className="text-xs font-medium text-muted-foreground">Files</p>
              {entry?.files.map((file) => <VaultFileRowView key={file.id} file={file} />)}
              {pending.map((file, i) => (
                <div key={`${file.name}-${i}`} className="flex items-center gap-2 rounded-lg border border-dashed p-2 text-sm">
                  <Paperclip className="size-4 text-muted-foreground" />
                  <span className="min-w-0 flex-1 truncate">{file.name}</span>
                  <span className="text-xs text-muted-foreground">{formatBytes(file.size)}</span>
                  <Button variant="ghost" size="icon-xs" aria-label="Remove" onClick={() => setPending((p) => p.filter((_, j) => j !== i))}>
                    <X />
                  </Button>
                </div>
              ))}
              <input ref={fileInput} type="file" multiple className="hidden" onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} />
              <Button variant="outline" size="sm" onClick={() => fileInput.current?.click()}>
                <FileUp /> Add files (encrypted, up to 50 MB each)
              </Button>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-[1fr_auto] sm:items-end">
            <Field id="vault-tags" label="Tags" hint="Comma separated — encrypted too.">
              <Input id="vault-tags" value={draft.tags} onChange={(e) => set("tags", e.target.value)} />
            </Field>
            <label className="flex items-center gap-2 pb-2 text-sm">
              <Switch checked={draft.favorite} onCheckedChange={(v) => set("favorite", v)} /> Favorite
            </label>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={() => void save()} disabled={busy}>
            {busy && <Loader2 className="animate-spin" />} {entry ? "Save" : "Encrypt & save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function SecretInput({ value, secret, onChange }: { value: string; secret: boolean; onChange: (v: string) => void }) {
  const [shown, setShown] = useState(false);
  return (
    <div className="relative flex-1">
      <Input
        aria-label="Field value"
        placeholder="Value"
        type={secret && !shown ? "password" : "text"}
        autoComplete="off"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="pr-16"
      />
      <div className="absolute top-1/2 right-1 flex -translate-y-1/2">
        {secret && (
          <Button variant="ghost" size="icon-xs" aria-label={shown ? "Hide" : "Show"} onClick={() => setShown(!shown)}>
            {shown ? <EyeOff /> : <Eye />}
          </Button>
        )}
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label="Copy"
          disabled={!value}
          onClick={() => void navigator.clipboard.writeText(value).then(() => toast.success("Copied — clears from view, not clipboard"))}
        >
          <Copy />
        </Button>
      </div>
    </div>
  );
}

/** Decrypts a file on demand for preview/download; object URLs are revoked on close. */
export function VaultFileRowView({ file }: { file: VaultEntry["files"][number] }) {
  const key = useVaultStore((s) => s.key);
  const userId = useVaultStore((s) => s.userId);
  const [url, setUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const name = file.meta?.name ?? "Encrypted file";
  const type = file.meta?.type ?? "application/octet-stream";

  useEffect(() => () => {
    if (url) URL.revokeObjectURL(url);
  }, [url]);

  const decrypt = async () => {
    if (!key || !userId) return null;
    setLoading(true);
    try {
      const blob = await downloadVaultFile(getSupabase(), key, userId, file);
      const objectUrl = URL.createObjectURL(blob);
      setUrl(objectUrl);
      return objectUrl;
    } catch (error) {
      toast.error(toErrorMessage(error));
      return null;
    } finally {
      setLoading(false);
    }
  };

  const download = async () => {
    const objectUrl = url ?? (await decrypt());
    if (!objectUrl) return;
    const a = document.createElement("a");
    a.href = objectUrl;
    a.download = name;
    a.click();
  };

  return (
    <div className="space-y-2 rounded-lg border border-border p-2">
      <div className="flex items-center gap-2 text-sm">
        <Paperclip className="size-4 text-muted-foreground" />
        <span className="min-w-0 flex-1 truncate">{name}</span>
        <Badge variant="outline">{formatBytes(file.meta?.size ?? file.size_bytes)}</Badge>
        {!url && (
          <Button variant="ghost" size="xs" onClick={() => void decrypt()} disabled={loading}>
            {loading ? <Loader2 className="animate-spin" /> : <Eye />} Preview
          </Button>
        )}
        <Button variant="ghost" size="icon-xs" aria-label={`Download ${name}`} onClick={() => void download()}>
          <Download />
        </Button>
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label={`Delete ${name}`}
          onClick={async () => {
            try {
              await deleteVaultFile(getSupabase(), file);
              await refreshVault();
            } catch (error) {
              toast.error(toErrorMessage(error));
            }
          }}
        >
          <Trash2 />
        </Button>
      </div>
      {loading && !url && <Skeleton className="h-40 w-full" />}
      {url && type.startsWith("image/") && (
        // eslint-disable-next-line @next/next/no-img-element -- decrypted local object URL
        <img src={url} alt={name} className="max-h-80 w-full rounded-md object-contain" />
      )}
      {url && type === "application/pdf" && <iframe src={url} title={name} className="h-80 w-full rounded-md" />}
      {url && type.startsWith("audio/") && <audio src={url} controls className="w-full" />}
      {url && type.startsWith("video/") && <video src={url} controls className="max-h-80 w-full rounded-md" />}
    </div>
  );
}
