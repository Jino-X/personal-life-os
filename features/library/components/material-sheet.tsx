"use client";

import { useEffect, useState } from "react";
import { Download, ExternalLink, Loader2, Plus, Sparkles, Star, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Slider } from "@/components/ui/slider";
import { Textarea } from "@/components/ui/textarea";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Field } from "@/components/shared/field";
import { useUserId } from "@/components/providers/auth-provider";
import { refreshLibrary, useAnnotations, useCollections, useLibraryFolders, useTags } from "@/features/library/hooks";
import { summarize } from "@/lib/ai/summarize";
import { getSupabase } from "@/lib/supabase/client";
import { toErrorMessage } from "@/lib/errors";
import { formatBytes, formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  addAnnotation,
  deleteAnnotation,
  deleteMaterial,
  libraryFileUrl,
  setMaterialTags,
  updateMaterial,
  type MaterialWithTags,
} from "@/services/library";
import { useAiStore } from "@/stores/ai-store";
import type { ReadingStatus } from "@/types/database";

export const STATUS_LABELS: Record<ReadingStatus, string> = {
  to_read: "To read",
  reading: "Reading",
  completed: "Completed",
  archived: "Archived",
};

export function MaterialSheet({ material, onOpenChange }: { material: MaterialWithTags | null; onOpenChange: (open: boolean) => void }) {
  return (
    <Sheet open={material !== null} onOpenChange={onOpenChange}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-xl">
        {material && <MaterialDetail key={material.id} material={material} onClose={() => onOpenChange(false)} />}
      </SheetContent>
    </Sheet>
  );
}

function MaterialDetail({ material, onClose }: { material: MaterialWithTags; onClose: () => void }) {
  const userId = useUserId();
  const { data: tags = [] } = useTags();
  const { data: folders = [] } = useLibraryFolders();
  const { data: collections = [] } = useCollections();
  const annotations = useAnnotations(material.id);
  const ai = useAiStore();
  const [notes, setNotes] = useState(material.notes ?? "");
  const [tagText, setTagText] = useState(
    material.study_material_tags.map((t) => tags.find((x) => x.id === t.tag_id)?.name).filter(Boolean).join(", "),
  );
  const [progress, setProgress] = useState(material.progress);
  const [summarizing, setSummarizing] = useState(false);
  const [quote, setQuote] = useState("");
  const [annotationNote, setAnnotationNote] = useState("");
  const [location, setLocation] = useState("");

  useEffect(() => {
    void updateMaterial(getSupabase(), material.id, { last_opened_at: new Date().toISOString() });
  }, [material.id]);

  const patch = async (values: Parameters<typeof updateMaterial>[2], message?: string) => {
    try {
      await updateMaterial(getSupabase(), material.id, values);
      await refreshLibrary();
      if (message) toast.success(message);
    } catch (error) {
      toast.error(toErrorMessage(error));
    }
  };

  const generateSummary = async () => {
    const source = [material.title, material.content, material.notes || notes].filter(Boolean).join("\n\n");
    if (source.length < 40) {
      toast.info("Add some notes or text first — summaries are generated from the material's text and your notes.");
      return;
    }
    setSummarizing(true);
    try {
      const { summary, model } = await summarize(source, {
        useAi: ai.enabled,
        modelId: ai.modelId,
        ensureModel: ai.ensureLoaded,
        language: /[஀-௿]/.test(source) ? "ta" : "en",
      });
      await patch({ ai_summary: summary, summary_model: model, summary_generated_at: new Date().toISOString() }, "Summary generated on this device");
    } finally {
      setSummarizing(false);
    }
  };

  return (
    <>
      <SheetHeader>
        <SheetTitle className="pr-6">{material.title}</SheetTitle>
        <SheetDescription className="flex flex-wrap items-center gap-2">
          <Badge variant="secondary" className="capitalize">{material.material_type}</Badge>
          <span>Added {formatDateTime(material.created_at)}</span>
        </SheetDescription>
      </SheetHeader>
      <div className="space-y-6 px-4 pb-8">
        <MaterialPreview material={material} />

        <div className="flex flex-wrap items-center gap-2">
          <Select value={material.reading_status} onValueChange={(v) => void patch({ reading_status: v as ReadingStatus, progress: v === "completed" ? 100 : material.progress })}>
            <SelectTrigger className="w-36" aria-label="Reading status">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Object.entries(STATUS_LABELS).map(([v, l]) => (
                <SelectItem key={v} value={v}>
                  {l}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button variant="outline" size="sm" onClick={() => void patch({ is_favorite: !material.is_favorite })}>
            <Star className={cn(material.is_favorite && "fill-warning text-warning")} /> {material.is_favorite ? "Favorited" : "Favorite"}
          </Button>
          <ConfirmDialog
            trigger={
              <Button variant="ghost" size="sm" className="text-destructive">
                <Trash2 /> Delete
              </Button>
            }
            title="Delete this material?"
            description="Notes, annotations and any uploaded file are deleted."
            onConfirm={async () => {
              await deleteMaterial(getSupabase(), material);
              await refreshLibrary();
              onClose();
            }}
          />
        </div>

        <div className="space-y-2">
          <p className="text-xs font-medium text-muted-foreground">Progress · {progress}%</p>
          <Slider value={[progress]} max={100} step={5} onValueChange={([v]) => setProgress(v)} onValueCommit={([v]) => void patch({ progress: v, reading_status: v === 100 ? "completed" : v > 0 && material.reading_status === "to_read" ? "reading" : material.reading_status })} aria-label="Progress" />
        </div>

        <section className="space-y-2 rounded-xl border border-border p-3">
          <div className="flex items-center justify-between">
            <p className="flex items-center gap-1.5 text-sm font-medium">
              <Sparkles className="size-4 text-primary" /> AI summary
            </p>
            <Button size="sm" variant="outline" onClick={() => void generateSummary()} disabled={summarizing}>
              {summarizing ? <Loader2 className="animate-spin" /> : <Sparkles />} {material.ai_summary ? "Regenerate" : "Summarize"}
            </Button>
          </div>
          {summarizing && ai.status === "loading" && <p className="text-xs text-muted-foreground">Loading on-device model… {Math.round(ai.progress * 100)}%</p>}
          {material.ai_summary ? (
            <>
              <p className="text-sm leading-relaxed">{material.ai_summary}</p>
              <p className="text-[11px] text-muted-foreground">
                {material.summary_model === "extractive" ? "Key sentences (extractive)" : `On-device · ${material.summary_model}`}
              </p>
            </>
          ) : (
            <p className="text-xs text-muted-foreground">
              Generated privately on this device from the text and your notes{ai.enabled ? "" : " (enable on-device AI in the assistant for richer summaries)"}.
            </p>
          )}
        </section>

        <Field id="mat-notes" label="My notes">
          <Textarea id="mat-notes" rows={5} value={notes} onChange={(e) => setNotes(e.target.value)} onBlur={() => notes !== (material.notes ?? "") && void patch({ notes: notes || null }, "Notes saved")} />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="mat-collection" label="Collection">
            <Select value={material.collection_id ?? "none"} onValueChange={(v) => void patch({ collection_id: v === "none" ? null : v })}>
              <SelectTrigger id="mat-collection" className="w-full">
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
          <Field id="mat-folder" label="Folder">
            <Select value={material.folder_id ?? "none"} onValueChange={(v) => void patch({ folder_id: v === "none" ? null : v })}>
              <SelectTrigger id="mat-folder" className="w-full">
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

        <Field id="mat-tags" label="Tags" hint="Comma separated — saved when you leave the field.">
          <Input
            id="mat-tags"
            value={tagText}
            onChange={(e) => setTagText(e.target.value)}
            onBlur={async () => {
              try {
                await setMaterialTags(getSupabase(), userId!, material.id, tagText.split(","));
                await refreshLibrary();
              } catch (error) {
                toast.error(toErrorMessage(error));
              }
            }}
          />
        </Field>

        <section className="space-y-3">
          <p className="text-sm font-medium">Annotations</p>
          {annotations.isLoading && !annotations.data ? (
            <Skeleton className="h-16" />
          ) : (
            <ul className="space-y-2">
              {(annotations.data ?? []).map((a) => (
                <li key={a.id} className="group rounded-lg border-l-4 bg-muted/40 p-2 text-sm" style={{ borderColor: a.color }}>
                  {a.quote && <p className="italic">“{a.quote}”</p>}
                  {a.note && <p className="text-muted-foreground">{a.note}</p>}
                  <div className="mt-1 flex items-center justify-between text-[11px] text-muted-foreground">
                    <span>{a.location ? `@ ${a.location}` : formatDateTime(a.created_at)}</span>
                    <button
                      type="button"
                      className="opacity-0 group-hover:opacity-100"
                      aria-label="Delete annotation"
                      onClick={async () => {
                        await deleteAnnotation(getSupabase(), a.id);
                        void annotations.mutate();
                      }}
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <div className="space-y-2 rounded-lg border border-dashed p-2">
            <Textarea rows={2} placeholder="Quote or highlight" value={quote} onChange={(e) => setQuote(e.target.value)} aria-label="Quote" />
            <Input placeholder="Your thought" value={annotationNote} onChange={(e) => setAnnotationNote(e.target.value)} aria-label="Annotation note" />
            <div className="flex gap-2">
              <Input placeholder="Page / timestamp" value={location} onChange={(e) => setLocation(e.target.value)} className="w-40" aria-label="Location" />
              <Button
                size="sm"
                variant="outline"
                disabled={!quote.trim() && !annotationNote.trim()}
                onClick={async () => {
                  try {
                    await addAnnotation(getSupabase(), {
                      user_id: userId!,
                      material_id: material.id,
                      quote: quote.trim() || null,
                      note: annotationNote.trim() || null,
                      location: location.trim() || null,
                    });
                    setQuote("");
                    setAnnotationNote("");
                    setLocation("");
                    void annotations.mutate();
                  } catch (error) {
                    toast.error(toErrorMessage(error));
                  }
                }}
              >
                <Plus /> Add annotation
              </Button>
            </div>
          </div>
        </section>
      </div>
    </>
  );
}

export function MaterialPreview({ material }: { material: MaterialWithTags }) {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!material.file_path) return;
    let cancelled = false;
    libraryFileUrl(getSupabase(), material.file_path).then((u) => !cancelled && setUrl(u)).catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [material.file_path]);

  if (material.material_type === "youtube" && material.youtube_id) {
    return (
      <div className="aspect-video overflow-hidden rounded-xl border border-border">
        <iframe
          src={`https://www.youtube-nocookie.com/embed/${material.youtube_id}`}
          title={material.title}
          className="size-full"
          allow="accelerometer; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
        />
      </div>
    );
  }
  if (material.material_type === "url" && material.url) {
    return (
      <a href={material.url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 rounded-xl border border-border p-3 hover:bg-muted">
        <ExternalLink className="size-5 shrink-0 text-muted-foreground" />
        <span className="min-w-0">
          <span className="block truncate text-sm font-medium">{material.url}</span>
          <span className="text-xs text-muted-foreground">Open original</span>
        </span>
      </a>
    );
  }
  if (material.material_type === "note") {
    return <div className="max-h-96 overflow-y-auto rounded-xl border border-border p-4 text-sm leading-relaxed whitespace-pre-wrap">{material.content}</div>;
  }
  if (material.file_path) {
    if (!url) return <Skeleton className="h-56 w-full rounded-xl" />;
    return (
      <div className="space-y-2">
        <div className="overflow-hidden rounded-xl border border-border bg-muted/40">
          {material.material_type === "pdf" && <iframe src={url} title={material.title} className="h-[28rem] w-full" />}
          {material.material_type === "image" && (
            // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL
            <img src={url} alt={material.title} className="max-h-[28rem] w-full object-contain" />
          )}
          {material.material_type === "audio" && <audio src={url} controls className="w-full p-3" />}
          {material.material_type === "video" && <video src={url} controls className="max-h-[28rem] w-full" />}
        </div>
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>{material.file_size ? formatBytes(material.file_size) : ""}</span>
          <Button variant="ghost" size="sm" onClick={async () => (window.location.href = await libraryFileUrl(getSupabase(), material.file_path!, true))}>
            <Download /> Download
          </Button>
        </div>
      </div>
    );
  }
  return null;
}
