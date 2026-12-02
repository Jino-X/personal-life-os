"use client";

import { useEffect, useRef, useState } from "react";
import { FileUp, Loader2, Paperclip } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Field } from "@/components/shared/field";
import { useUserId } from "@/components/providers/auth-provider";
import { refreshLibrary, useCollections, useLibraryFolders } from "@/features/library/hooks";
import { getSupabase } from "@/lib/supabase/client";
import { toErrorMessage } from "@/lib/errors";
import { MB, validateFile } from "@/lib/files";
import { formatBytes } from "@/lib/format";
import { createMaterial, deleteMaterial, setMaterialTags, updateMaterial, uploadLibraryFile, youtubeId } from "@/services/library";
import type { StudyMaterialType } from "@/types/database";

type Kind = "link" | "note" | "file";
const FILE_ACCEPT = "application/pdf,image/*,audio/*,video/*";

function typeForFile(file: File): StudyMaterialType {
  if (file.type === "application/pdf") return "pdf";
  if (file.type.startsWith("image/")) return "image";
  if (file.type.startsWith("audio/")) return "audio";
  return "video";
}

/** Add a note, URL/YouTube link or file to the knowledge library. */
export function MaterialDialog({
  open,
  onOpenChange,
  defaults,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaults?: { title?: string; url?: string };
  onCreated?: (id: string) => void;
}) {
  const userId = useUserId();
  const { data: folders = [] } = useLibraryFolders();
  const { data: collections = [] } = useCollections();
  const [kind, setKind] = useState<Kind>("link");
  const [title, setTitle] = useState("");
  const [url, setUrl] = useState("");
  const [content, setContent] = useState("");
  const [notes, setNotes] = useState("");
  const [tags, setTags] = useState("");
  const [folderId, setFolderId] = useState<string | null>(null);
  const [collectionId, setCollectionId] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    queueMicrotask(() => {
      setKind(defaults?.url ? "link" : "link");
      setTitle(defaults?.title ?? "");
      setUrl(defaults?.url ?? "");
      setContent("");
      setNotes("");
      setTags("");
      setFile(null);
    });
  }, [open, defaults]);

  const ytId = kind === "link" ? youtubeId(url) : null;

  const save = async () => {
    if (!userId) return;
    let materialType: StudyMaterialType;
    let finalTitle = title.trim();
    if (kind === "link") {
      if (!/^https?:\/\/\S+$/i.test(url.trim())) return toast.error("Enter a link starting with http:// or https://");
      materialType = ytId ? "youtube" : "url";
      if (!finalTitle) {
        try {
          finalTitle = ytId ? "YouTube video" : new URL(url.trim()).hostname.replace(/^www\./, "");
        } catch {
          finalTitle = "Link";
        }
      }
    } else if (kind === "note") {
      materialType = "note";
      if (!finalTitle) return toast.error("Give the note a title.");
      if (!content.trim()) return toast.error("Write something first.");
    } else {
      if (!file) return toast.error("Choose a file.");
      const check = await validateFile(file, { allowed: ["application/pdf", "image/*", "audio/*", "video/*"], maxBytes: 50 * MB });
      if (!check.ok) return toast.error(check.error);
      materialType = typeForFile(file);
      finalTitle ||= file.name.replace(/\.[^.]+$/, "");
    }

    setBusy(true);
    const supabase = getSupabase();
    const id = crypto.randomUUID();
    try {
      await createMaterial(supabase, {
        id,
        user_id: userId,
        material_type: materialType,
        title: finalTitle.slice(0, 300),
        url: kind === "link" ? url.trim() : null,
        youtube_id: ytId,
        content: kind === "note" ? content : null,
        notes: notes.trim() || null,
        folder_id: folderId,
        collection_id: collectionId,
      });
      if (file && kind === "file") {
        try {
          const path = await uploadLibraryFile(supabase, userId, id, file);
          await updateMaterial(supabase, id, { file_path: path, file_mime: file.type, file_size: file.size });
        } catch (error) {
          await deleteMaterial(supabase, { id, file_path: null });
          throw error;
        }
      }
      const tagList = tags.split(",").map((t) => t.trim()).filter(Boolean);
      if (tagList.length) await setMaterialTags(supabase, userId, id, tagList);
      await refreshLibrary();
      toast.success("Saved to your library");
      onCreated?.(id);
      onOpenChange(false);
    } catch (error) {
      toast.error(toErrorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Add study material</DialogTitle>
          <DialogDescription>Links, YouTube videos, notes, PDFs, images, audio and video.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <ToggleGroup type="single" variant="outline" value={kind} onValueChange={(v) => v && setKind(v as Kind)} className="w-full">
            <ToggleGroupItem value="link" className="flex-1">
              Link / YouTube
            </ToggleGroupItem>
            <ToggleGroupItem value="note" className="flex-1">
              Note
            </ToggleGroupItem>
            <ToggleGroupItem value="file" className="flex-1">
              File
            </ToggleGroupItem>
          </ToggleGroup>

          {kind === "link" && (
            <Field id="m-url" label="URL" hint={ytId ? "YouTube video detected — it will play inside the library." : undefined}>
              <Input id="m-url" type="url" inputMode="url" placeholder="https://" value={url} onChange={(e) => setUrl(e.target.value)} autoFocus />
            </Field>
          )}
          {kind === "file" && (
            <div className="space-y-2">
              <input ref={fileInput} type="file" accept={FILE_ACCEPT} className="hidden" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
              {file ? (
                <div className="flex items-center gap-2 rounded-lg border p-2 text-sm">
                  <Paperclip className="size-4 text-muted-foreground" />
                  <span className="min-w-0 flex-1 truncate">{file.name}</span>
                  <span className="text-xs text-muted-foreground">{formatBytes(file.size)}</span>
                </div>
              ) : null}
              <Button variant="outline" onClick={() => fileInput.current?.click()}>
                <FileUp /> {file ? "Choose another file" : "Choose a file (up to 50 MB)"}
              </Button>
            </div>
          )}
          <Field id="m-title" label="Title">
            <Input id="m-title" value={title} onChange={(e) => setTitle(e.target.value)} />
          </Field>
          {kind === "note" && (
            <Field id="m-content" label="Note">
              <Textarea id="m-content" rows={8} value={content} onChange={(e) => setContent(e.target.value)} />
            </Field>
          )}
          <Field id="m-notes" label={kind === "note" ? "Extra notes" : "My notes"}>
            <Textarea id="m-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="m-collection" label="Collection">
              <Select value={collectionId ?? "none"} onValueChange={(v) => setCollectionId(v === "none" ? null : v)}>
                <SelectTrigger id="m-collection" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">None</SelectItem>
                  {collections.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field id="m-folder" label="Folder">
              <Select value={folderId ?? "none"} onValueChange={(v) => setFolderId(v === "none" ? null : v)}>
                <SelectTrigger id="m-folder" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">None</SelectItem>
                  {folders.map((f) => (
                    <SelectItem key={f.id} value={f.id}>
                      {f.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </div>
          <Field id="m-tags" label="Tags" hint="Comma separated">
            <Input id="m-tags" value={tags} onChange={(e) => setTags(e.target.value)} />
          </Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={() => void save()} disabled={busy}>
            {busy && <Loader2 className="animate-spin" />} Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
