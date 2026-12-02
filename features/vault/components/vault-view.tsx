"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  FileText,
  Folder,
  FolderPlus,
  Globe,
  Image as ImageIcon,
  KeyRound,
  Lock,
  Music,
  NotebookPen,
  Plus,
  Search,
  Settings2,
  Star,
  Trash2,
  Upload,
  UserRound,
  Video,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { CardGridSkeleton, PageSkeleton } from "@/components/shared/loading";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState, ErrorState } from "@/components/shared/states";
import { useUserId } from "@/components/providers/auth-provider";
import { VaultSetup, VaultUnlock } from "@/features/vault/components/vault-gate";
import { VAULT_TYPE_LABELS, VaultItemDialog } from "@/features/vault/components/vault-item-dialog";
import { VaultSettingsDialog } from "@/features/vault/components/vault-settings-dialog";
import { refreshVault, useVaultEntries, useVaultFolders, useVaultKeys } from "@/features/vault/hooks";
import { getSupabase } from "@/lib/supabase/client";
import { toErrorMessage } from "@/lib/errors";
import { formatRelative } from "@/lib/format";
import { cn } from "@/lib/utils";
import { deleteVaultFolder, deleteVaultItem, saveVaultFolder, setVaultFavorite, touchVaultItem, type VaultEntry } from "@/services/vault";
import { useVaultStore } from "@/stores/vault-store";
import { VAULT_CATEGORIES, type VaultItemType } from "@/types/database";

export const VAULT_TYPE_ICONS: Record<VaultItemType, LucideIcon> = {
  note: NotebookPen,
  personal_info: UserRound,
  link: Globe,
  image: ImageIcon,
  pdf: FileText,
  audio: Music,
  video: Video,
  document: FileText,
};

export function VaultView() {
  const keys = useVaultKeys();
  const unlocked = useVaultStore((s) => s.key !== null);
  const lock = useVaultStore((s) => s.lock);

  if (keys.error && !keys.data) return <ErrorState error={keys.error} onRetry={() => void keys.mutate()} />;
  if (keys.isLoading && keys.data === undefined) return <PageSkeleton />;

  return (
    <div>
      <PageHeader
        title="Private Vault"
        description="End-to-end encrypted on your device with AES-256-GCM. Only you hold the key."
        actions={
          unlocked ? (
            <Button variant="outline" onClick={lock}>
              <Lock /> Lock vault
            </Button>
          ) : undefined
        }
      />
      {!keys.data ? <VaultSetup /> : !unlocked ? <VaultUnlock keys={keys.data} /> : <VaultBrowser />}
    </div>
  );
}

function VaultBrowser() {
  const router = useRouter();
  const params = useSearchParams();
  const userId = useUserId();
  const entries = useVaultEntries();
  const folders = useVaultFolders();
  const [query, setQuery] = useState("");
  const [folderId, setFolderId] = useState<string | "all">("all");
  const [category, setCategory] = useState<string>("all");
  const [type, setType] = useState<string>("all");
  const [favorites, setFavorites] = useState(false);
  const [editing, setEditing] = useState<{ entry: VaultEntry | null; type: VaultItemType; defaults?: { title?: string; body?: string } } | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [newFolder, setNewFolder] = useState<string | null>(null);

  // Deep links: /vault?action=new-note (dashboard quick action, voice assistant).
  useEffect(() => {
    if (params.get("action") === "new-note") {
      const title = params.get("title") ?? undefined;
      const body = params.get("body") ?? undefined;
      queueMicrotask(() => setEditing({ entry: null, type: "note", defaults: { title, body } }));
      router.replace("/vault", { scroll: false });
    }
  }, [params, router]);

  const all = useMemo(() => entries.data ?? [], [entries.data]);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return all.filter((e) => {
      if (folderId !== "all" && e.folder_id !== folderId) return false;
      if (category !== "all" && e.category !== category) return false;
      if (type !== "all" && e.item_type !== type) return false;
      if (favorites && !e.is_favorite) return false;
      if (!q) return true;
      const p = e.payload;
      const haystack = [p?.title, p?.body, p?.url, ...(p?.tags ?? []), ...(p?.fields ?? []).map((f) => f.label), ...e.files.map((f) => f.meta?.name)]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [all, query, folderId, category, type, favorites]);
  const recent = all.slice(0, 4);

  const newItem = (t: VaultItemType) => setEditing({ entry: null, type: t });

  const addFolder = async () => {
    const name = newFolder?.trim();
    if (!name || !userId) return;
    try {
      await saveVaultFolder(getSupabase(), userId, name.slice(0, 60), "#94a3b8");
      setNewFolder(null);
      await refreshVault();
    } catch (error) {
      toast.error(toErrorMessage(error));
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[220px_minmax(0,1fr)]">
      <aside className="space-y-4">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button className="w-full">
              <Plus /> New
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-56">
            <DropdownMenuItem onSelect={() => newItem("note")}>
              <NotebookPen /> Secure note
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => newItem("personal_info")}>
              <UserRound /> Personal info
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => newItem("link")}>
              <Globe /> Website link
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => newItem("document")}>
              <Upload /> Upload files
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <nav aria-label="Vault folders" className="space-y-0.5">
          <FolderButton active={folderId === "all" && !favorites} icon={KeyRound} label="All items" count={all.length} onClick={() => { setFolderId("all"); setFavorites(false); }} />
          <FolderButton active={favorites} icon={Star} label="Favorites" count={all.filter((e) => e.is_favorite).length} onClick={() => { setFavorites(true); setFolderId("all"); }} />
          <div className="flex items-center justify-between px-2 pt-3 pb-1">
            <span className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">Folders</span>
            <Button variant="ghost" size="icon-xs" aria-label="New folder" onClick={() => setNewFolder("")}>
              <FolderPlus />
            </Button>
          </div>
          {newFolder !== null && (
            <form
              className="px-1 pb-1"
              onSubmit={(e) => {
                e.preventDefault();
                void addFolder();
              }}
            >
              <Input
                autoFocus
                value={newFolder}
                onChange={(e) => setNewFolder(e.target.value)}
                onBlur={() => !newFolder.trim() && setNewFolder(null)}
                placeholder="Folder name (not encrypted)"
                className="h-8 text-sm"
                aria-label="New folder name"
              />
            </form>
          )}
          {(folders.data ?? []).map((f) => (
            <div key={f.id} className="group flex items-center">
              <FolderButton
                active={folderId === f.id}
                icon={Folder}
                label={f.name}
                count={all.filter((e) => e.folder_id === f.id).length}
                onClick={() => { setFolderId(f.id); setFavorites(false); }}
              />
              <ConfirmDialog
                trigger={
                  <Button variant="ghost" size="icon-xs" className="opacity-0 group-hover:opacity-100" aria-label={`Delete folder ${f.name}`}>
                    <Trash2 />
                  </Button>
                }
                title={`Delete folder “${f.name}”?`}
                description="Items in it are kept and moved out of the folder."
                onConfirm={async () => {
                  await deleteVaultFolder(getSupabase(), f.id);
                  if (folderId === f.id) setFolderId("all");
                  await refreshVault();
                }}
              />
            </div>
          ))}
        </nav>
        <Button variant="ghost" size="sm" className="w-full justify-start text-muted-foreground" onClick={() => setSettingsOpen(true)}>
          <Settings2 /> Vault security
        </Button>
      </aside>

      <section className="min-w-0 space-y-4">
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search titles, notes, tags… (searched locally after decryption)" className="pl-8" aria-label="Search vault" />
          </div>
          <Select value={type} onValueChange={setType}>
            <SelectTrigger className="w-40" aria-label="Type">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All types</SelectItem>
              {Object.entries(VAULT_TYPE_LABELS).map(([v, l]) => (
                <SelectItem key={v} value={v}>
                  {l}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={category} onValueChange={setCategory}>
            <SelectTrigger className="w-36 capitalize" aria-label="Category">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All categories</SelectItem>
              {VAULT_CATEGORIES.map((c) => (
                <SelectItem key={c} value={c} className="capitalize">
                  {c}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {entries.error && !entries.data ? (
          <ErrorState error={entries.error} onRetry={() => void entries.mutate()} />
        ) : entries.isLoading && !entries.data ? (
          <CardGridSkeleton count={6} />
        ) : all.length === 0 ? (
          <EmptyState
            icon={Lock}
            title="Your vault is empty"
            description="Add secure notes, ID numbers, documents, photos, recordings or links. Everything is encrypted before upload."
            action={<Button size="sm" onClick={() => newItem("note")}>Create a secure note</Button>}
          />
        ) : (
          <>
            {!query && folderId === "all" && !favorites && type === "all" && category === "all" && (
              <div>
                <h2 className="mb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">Recently added</h2>
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                  {recent.map((e) => (
                    <VaultCard key={`recent-${e.id}`} entry={e} compact onOpen={() => setEditing({ entry: e, type: e.item_type })} />
                  ))}
                </div>
              </div>
            )}
            <div>
              <h2 className="mb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">{filtered.length} items</h2>
              {filtered.length === 0 ? (
                <EmptyState icon={Search} title="No matching items" />
              ) : (
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {filtered.map((e) => (
                    <VaultCard key={e.id} entry={e} onOpen={() => setEditing({ entry: e, type: e.item_type })} />
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </section>

      <VaultItemDialog
        open={editing !== null}
        entry={editing?.entry ?? null}
        newType={editing?.type ?? "note"}
        defaults={editing?.defaults}
        onOpenChange={(o) => !o && setEditing(null)}
      />
      <VaultSettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} />
    </div>
  );
}

function FolderButton({ active, icon: Icon, label, count, onClick }: { active: boolean; icon: LucideIcon; label: string; count: number; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex w-full min-w-0 items-center gap-2 rounded-lg px-2 py-1.5 text-sm transition-colors",
        active ? "bg-accent text-accent-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground",
      )}
    >
      <Icon className="size-4 shrink-0" />
      <span className="min-w-0 flex-1 truncate text-left">{label}</span>
      <span className="text-xs tabular">{count}</span>
    </button>
  );
}

function VaultCard({ entry, onOpen, compact }: { entry: VaultEntry; onOpen: () => void; compact?: boolean }) {
  const Icon = VAULT_TYPE_ICONS[entry.item_type];
  const title = entry.payload?.title ?? "Unable to decrypt";
  return (
    <Card size="sm" className="group animate-fade-in transition-colors hover:bg-muted/40">
      <CardContent className="flex items-start gap-3">
        <button
          type="button"
          className="flex min-w-0 flex-1 items-start gap-3 text-left outline-none"
          onClick={() => {
            void touchVaultItem(getSupabase(), entry.id);
            onOpen();
          }}
        >
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted">
            <Icon className="size-4" aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className={cn("block truncate text-sm font-medium", !entry.payload && "text-destructive")}>{title}</span>
            <span className="block truncate text-xs text-muted-foreground">
              {VAULT_TYPE_LABELS[entry.item_type]} · {formatRelative(entry.created_at)}
            </span>
            {!compact && entry.payload?.tags?.length ? (
              <span className="mt-1.5 flex flex-wrap gap-1">
                {entry.payload.tags.slice(0, 3).map((t) => (
                  <Badge key={t} variant="secondary" className="h-4 px-1.5 text-[10px]">
                    {t}
                  </Badge>
                ))}
              </span>
            ) : null}
          </span>
        </button>
        <div className="flex flex-col items-center gap-1">
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={entry.is_favorite ? "Remove from favorites" : "Add to favorites"}
            onClick={async () => {
              await setVaultFavorite(getSupabase(), entry.id, !entry.is_favorite);
              await refreshVault();
            }}
          >
            <Star className={cn(entry.is_favorite && "fill-warning text-warning")} />
          </Button>
          {!compact && (
            <ConfirmDialog
              trigger={
                <Button variant="ghost" size="icon-xs" className="opacity-0 group-hover:opacity-100" aria-label={`Delete ${title}`}>
                  <Trash2 />
                </Button>
              }
              title="Delete this vault item?"
              description="The encrypted item and its files are permanently deleted."
              onConfirm={async () => {
                try {
                  await deleteVaultItem(getSupabase(), entry);
                  await refreshVault();
                  toast.success("Deleted");
                } catch (error) {
                  toast.error(toErrorMessage(error));
                }
              }}
            />
          )}
        </div>
      </CardContent>
    </Card>
  );
}
