"use client";

import { useDeferredValue, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  BookMarked,
  FileText,
  Folder,
  FolderPlus,
  Globe,
  Headphones,
  Image as ImageIcon,
  Layers,
  Library,
  NotebookText,
  Plus,
  Search,
  Star,
  Tag,
  Trash2,
  Video,
  MonitorPlay,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { CardGridSkeleton } from "@/components/shared/loading";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState, ErrorState } from "@/components/shared/states";
import { useUserId } from "@/components/providers/auth-provider";
import { MaterialSheet, STATUS_LABELS } from "@/features/library/components/material-sheet";
import { refreshLibrary, useCollections, useLibraryFolders, useMaterials, useTags } from "@/features/library/hooks";
import { getSupabase } from "@/lib/supabase/client";
import { toErrorMessage } from "@/lib/errors";
import { formatRelative } from "@/lib/format";
import { cn } from "@/lib/utils";
import { deleteCollection, deleteFolder, deleteTag, getMaterial, saveCollection, saveFolder, type MaterialWithTags } from "@/services/library";
import { useQuickActions } from "@/stores/quick-actions-store";
import type { ReadingStatus, StudyMaterialType } from "@/types/database";

export const MATERIAL_ICONS: Record<StudyMaterialType, LucideIcon> = {
  note: NotebookText,
  url: Globe,
  youtube: MonitorPlay,
  pdf: FileText,
  image: ImageIcon,
  audio: Headphones,
  video: Video,
};

type Scope = { kind: "all" } | { kind: "favorites" } | { kind: "folder"; id: string } | { kind: "collection"; id: string } | { kind: "tag"; id: string };

/** Highlights <<matches>> from ts_headline without using innerHTML. */
function Headline({ text }: { text: string }) {
  const parts = text.split(/(<<.*?>>)/g);
  return (
    <p className="line-clamp-2 text-xs text-muted-foreground">
      {parts.map((p, i) =>
        p.startsWith("<<") ? (
          <mark key={i} className="rounded bg-warning/30 px-0.5 text-foreground">
            {p.slice(2, -2)}
          </mark>
        ) : (
          <span key={i}>{p}</span>
        ),
      )}
    </p>
  );
}

export function LibraryView() {
  const router = useRouter();
  const params = useSearchParams();
  const userId = useUserId();
  const open = useQuickActions((s) => s.open);
  const [scope, setScope] = useState<Scope>({ kind: "all" });
  const [type, setType] = useState<StudyMaterialType | "all">("all");
  const [status, setStatus] = useState<ReadingStatus | "all">("all");
  const [search, setSearch] = useState("");
  const deferred = useDeferredValue(search);
  const [selected, setSelected] = useState<MaterialWithTags | null>(null);
  const [creating, setCreating] = useState<"folder" | "collection" | null>(null);
  const [newName, setNewName] = useState("");

  const filters = {
    type,
    status,
    favorites: scope.kind === "favorites",
    folderId: scope.kind === "folder" ? scope.id : null,
    collectionId: scope.kind === "collection" ? scope.id : null,
    tagId: scope.kind === "tag" ? scope.id : null,
  };
  const materials = useMaterials(filters, deferred);
  const folders = useLibraryFolders();
  const collections = useCollections();
  const tags = useTags();

  useEffect(() => {
    const itemId = params.get("item");
    if (params.get("action") === "add") open({ type: "study-material", defaults: { url: params.get("url") ?? undefined, title: params.get("title") ?? undefined } });
    if (itemId) getMaterial(getSupabase(), itemId).then(setSelected).catch(() => toast.error("That item could not be found."));
    if (params.get("action") || itemId) router.replace("/library", { scroll: false });
  }, [params, open, router]);

  // Keep the open sheet in sync after edits.
  const items = materials.data?.items ?? [];
  const current = selected ? (items.find((m) => m.id === selected.id) ?? selected) : null;

  const createGroup = async () => {
    const name = newName.trim();
    if (!name || !userId || !creating) return;
    try {
      if (creating === "folder") await saveFolder(getSupabase(), userId, { name });
      else await saveCollection(getSupabase(), userId, { name });
      setCreating(null);
      setNewName("");
      await refreshLibrary();
    } catch (error) {
      toast.error(toErrorMessage(error));
    }
  };

  const scopeButton = (s: Scope, icon: LucideIcon, label: string, onDelete?: () => Promise<void>, color?: string) => {
    const active = JSON.stringify(scope) === JSON.stringify(s);
    const Icon = icon;
    return (
      <div key={`${s.kind}-${"id" in s ? s.id : ""}`} className="group flex items-center">
        <button
          type="button"
          onClick={() => setScope(s)}
          className={cn(
            "flex min-w-0 flex-1 items-center gap-2 rounded-lg px-2 py-1.5 text-sm transition-colors",
            active ? "bg-accent text-accent-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground",
          )}
        >
          <Icon className="size-4 shrink-0" style={color ? { color } : undefined} />
          <span className="truncate">{label}</span>
        </button>
        {onDelete && (
          <ConfirmDialog
            trigger={
              <Button variant="ghost" size="icon-xs" className="opacity-0 group-hover:opacity-100" aria-label={`Delete ${label}`}>
                <Trash2 />
              </Button>
            }
            title={`Delete “${label}”?`}
            description="Materials are kept; they are just removed from this group."
            onConfirm={async () => {
              await onDelete();
              setScope({ kind: "all" });
              await refreshLibrary();
            }}
          />
        )}
      </div>
    );
  };

  return (
    <div>
      <PageHeader
        title="Knowledge Library"
        description="Notes, links, videos and documents — searchable, annotated and summarised on-device."
        actions={
          <Button onClick={() => open({ type: "study-material" })}>
            <Plus /> Add material
          </Button>
        }
      />
      <div className="grid gap-6 lg:grid-cols-[220px_minmax(0,1fr)]">
        <aside className="space-y-4">
          <nav className="space-y-0.5" aria-label="Library sections">
            {scopeButton({ kind: "all" }, Library, "All materials")}
            {scopeButton({ kind: "favorites" }, Star, "Favorites")}
          </nav>
          {(["collection", "folder"] as const).map((group) => {
            const list = group === "collection" ? (collections.data ?? []) : (folders.data ?? []);
            return (
              <div key={group}>
                <div className="flex items-center justify-between px-2 pb-1">
                  <span className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">{group === "collection" ? "Collections" : "Folders"}</span>
                  <Button variant="ghost" size="icon-xs" aria-label={`New ${group}`} onClick={() => setCreating(group)}>
                    {group === "collection" ? <Plus /> : <FolderPlus />}
                  </Button>
                </div>
                {creating === group && (
                  <form className="px-1 pb-1" onSubmit={(e) => { e.preventDefault(); void createGroup(); }}>
                    <Input autoFocus value={newName} onChange={(e) => setNewName(e.target.value)} onBlur={() => !newName.trim() && setCreating(null)} placeholder={`${group === "collection" ? "Collection" : "Folder"} name`} className="h-8" />
                  </form>
                )}
                {list.map((g) =>
                  scopeButton(
                    { kind: group, id: g.id },
                    group === "collection" ? Layers : Folder,
                    g.name,
                    () => (group === "collection" ? deleteCollection(getSupabase(), g.id) : deleteFolder(getSupabase(), g.id)),
                    g.color,
                  ),
                )}
              </div>
            );
          })}
          {(tags.data?.length ?? 0) > 0 && (
            <div>
              <p className="px-2 pb-1 text-[11px] font-medium tracking-wide text-muted-foreground uppercase">Tags</p>
              {(tags.data ?? []).map((t) => scopeButton({ kind: "tag", id: t.id }, Tag, t.name, () => deleteTag(getSupabase(), t.id)))}
            </div>
          )}
        </aside>

        <section className="min-w-0 space-y-4">
          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder='Full-text search, e.g. "react hooks" -class' className="pl-8" aria-label="Search library" />
            </div>
            <Select value={type} onValueChange={(v) => setType(v as typeof type)}>
              <SelectTrigger className="w-36" aria-label="Type">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All types</SelectItem>
                {Object.keys(MATERIAL_ICONS).map((t) => (
                  <SelectItem key={t} value={t} className="capitalize">
                    {t === "url" ? "Links" : t}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={status} onValueChange={(v) => setStatus(v as typeof status)}>
              <SelectTrigger className="w-36" aria-label="Reading status">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Active</SelectItem>
                {Object.entries(STATUS_LABELS).map(([v, l]) => (
                  <SelectItem key={v} value={v}>
                    {l}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {materials.error && !materials.data ? (
            <ErrorState error={materials.error} onRetry={() => void materials.mutate()} />
          ) : materials.isLoading && !materials.data ? (
            <CardGridSkeleton count={6} />
          ) : items.length === 0 ? (
            <EmptyState
              icon={BookMarked}
              title={search ? "No matches" : "Your library is empty"}
              description={search ? "Try different words — search covers titles, notes, summaries and note text." : "Save links, YouTube videos, notes, PDFs, images and recordings to learn from later."}
              action={!search && <Button size="sm" onClick={() => open({ type: "study-material" })}>Add your first material</Button>}
            />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {items.map((m) => {
                const Icon = MATERIAL_ICONS[m.material_type];
                const headline = materials.data?.hits?.get(m.id);
                return (
                  <Card key={m.id} size="sm" className="animate-fade-in cursor-pointer transition-colors hover:bg-muted/40" onClick={() => setSelected(m)}>
                    {m.youtube_id && (
                      // eslint-disable-next-line @next/next/no-img-element -- public YouTube thumbnail
                      <img src={`https://i.ytimg.com/vi/${m.youtube_id}/mqdefault.jpg`} alt="" loading="lazy" className="aspect-video w-full object-cover" />
                    )}
                    <CardContent className="space-y-2">
                      <div className="flex items-start gap-2">
                        <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                        <p className="line-clamp-2 flex-1 text-sm font-medium">{m.title}</p>
                        {m.is_favorite && <Star className="size-3.5 shrink-0 fill-warning text-warning" aria-label="Favorite" />}
                      </div>
                      {headline ? <Headline text={headline} /> : m.ai_summary ? <p className="line-clamp-2 text-xs text-muted-foreground">{m.ai_summary}</p> : null}
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                        <Badge variant={m.reading_status === "completed" ? "secondary" : "outline"} className="h-5 text-[10px]">
                          {STATUS_LABELS[m.reading_status]}
                          {m.reading_status === "reading" ? ` · ${m.progress}%` : ""}
                        </Badge>
                        <span>{formatRelative(m.updated_at)}</span>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </section>
      </div>
      <MaterialSheet material={current} onOpenChange={(o) => !o && setSelected(null)} />
    </div>
  );
}
