"use client";

import { useState } from "react";
import { Check, Copy, HandHeart, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Field } from "@/components/shared/field";
import { ListSkeleton } from "@/components/shared/loading";
import { EmptyState } from "@/components/shared/states";
import { useUserId } from "@/components/providers/auth-provider";
import { refreshBible, useBibleNotes, useFavorites, usePrayers, useReadings } from "@/features/bible/hooks";
import { useSettings } from "@/hooks/use-profile";
import { reference } from "@/lib/bible/books";
import { PLANS, planChapters, planDay } from "@/lib/bible/plans";
import { t } from "@/lib/i18n";
import { getSupabase } from "@/lib/supabase/client";
import { toErrorMessage } from "@/lib/errors";
import { formatDate, formatRelative, toISODate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { deleteFavorite, deleteNote, deletePrayer, markPrayed, savePrayer } from "@/services/bible";
import type { ContentLanguage, PrayerCategory, PrayerJournalRow } from "@/types/database";

export function PlansPanel({ lang }: { lang: ContentLanguage }) {
  const { settings, save } = useSettings();
  const active = settings?.bible_plan_id ?? null;
  const readings = useReadings(active);
  const read = new Set((readings.data ?? []).map((r) => `${r.book_id}:${r.chapter}`));

  const start = async (id: string | null) => {
    try {
      await save({ bible_plan_id: id, bible_plan_started_on: id ? toISODate() : null });
      toast.success(id ? (lang === "ta" ? "திட்டம் தொடங்கியது" : "Plan started") : lang === "ta" ? "திட்டம் நிறுத்தப்பட்டது" : "Plan stopped");
    } catch (error) {
      toast.error(toErrorMessage(error));
    }
  };

  return (
    <div className="grid gap-4 md:grid-cols-2">
      {PLANS.map((plan) => {
        const isActive = plan.id === active;
        const day = isActive && settings?.bible_plan_started_on ? planDay(plan, settings.bible_plan_started_on, toISODate()) : null;
        const completed = isActive
          ? Array.from({ length: plan.days }, (_, i) => i + 1).filter((d) => planChapters(plan, d).every((c) => read.has(`${c.book}:${c.chapter}`))).length
          : 0;
        return (
          <Card key={plan.id} className={cn(isActive && "ring-2 ring-primary/40")}>
            <CardHeader>
              <CardTitle lang={lang}>{plan.name[lang]}</CardTitle>
              <CardDescription lang={lang}>{plan.description[lang]}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {isActive ? (
                <>
                  <Badge>{t(lang, "currentPlan")}</Badge>
                  <p className="text-sm">
                    {t(lang, "day")} {day} {t(lang, "of")} {plan.days} · {completed} {t(lang, "days")} ✓
                  </p>
                  <div className="flex gap-2">
                    <Button size="sm" variant="outline" onClick={() => void start(plan.id)}>
                      {t(lang, "restart")}
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => void start(null)}>
                      {t(lang, "stop")}
                    </Button>
                  </div>
                </>
              ) : (
                <Button size="sm" onClick={() => void start(plan.id)}>
                  {t(lang, "startPlan")} · {plan.days} {t(lang, "days")}
                </Button>
              )}
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}

export function SavedPanel({ lang, onOpen }: { lang: ContentLanguage; onOpen: (book: string, chapter: number) => void }) {
  const favorites = useFavorites();
  const notes = useBibleNotes();
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <section className="space-y-3">
        <h2 className="text-sm font-semibold">{t(lang, "favorites")}</h2>
        {favorites.isLoading && !favorites.data ? (
          <ListSkeleton rows={3} />
        ) : !favorites.data?.length ? (
          <EmptyState icon={Check} title={t(lang, "noFavorites")} />
        ) : (
          favorites.data.map((f) => (
            <Card key={f.id} size="sm" className="border-l-4" style={{ borderLeftColor: f.color }}>
              <CardContent className="space-y-2">
                <p lang={f.language} className={f.language === "ta" ? "leading-7" : "leading-relaxed"}>“{f.text_snapshot}”</p>
                <div className="flex items-center gap-1">
                  <button type="button" className="text-sm font-medium text-primary hover:underline" onClick={() => onOpen(f.book_id, f.chapter)} lang={f.language}>
                    {f.reference}
                  </button>
                  <span className="text-xs text-muted-foreground">· {f.translation_id}</span>
                  <Button variant="ghost" size="icon-xs" className="ml-auto" aria-label="Copy" onClick={() => void navigator.clipboard.writeText(`${f.text_snapshot} — ${f.reference}`)}>
                    <Copy />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    aria-label="Remove"
                    onClick={async () => {
                      await deleteFavorite(getSupabase(), f.id);
                      await refreshBible();
                    }}
                  >
                    <Trash2 />
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))
        )}
      </section>
      <section className="space-y-3">
        <h2 className="text-sm font-semibold">{t(lang, "notes")}</h2>
        {notes.isLoading && !notes.data ? (
          <ListSkeleton rows={3} />
        ) : !notes.data?.length ? (
          <EmptyState icon={Pencil} title={t(lang, "noNotes")} />
        ) : (
          notes.data.map((n) => (
            <Card key={n.id} size="sm">
              <CardContent className="space-y-1.5">
                <div className="flex items-center gap-2">
                  <button type="button" className="text-sm font-medium text-primary hover:underline" onClick={() => onOpen(n.book_id, n.chapter)} lang={lang}>
                    {reference(n.book_id, n.chapter, n.verse, lang)}
                  </button>
                  <span className="text-xs text-muted-foreground">{formatRelative(n.updated_at, lang)}</span>
                  <ConfirmDialog
                    trigger={
                      <Button variant="ghost" size="icon-xs" className="ml-auto" aria-label="Delete note">
                        <Trash2 />
                      </Button>
                    }
                    title="Delete this note?"
                    onConfirm={async () => {
                      await deleteNote(getSupabase(), n.id);
                      await refreshBible();
                    }}
                  />
                </div>
                <p className="text-sm whitespace-pre-wrap">{n.body}</p>
              </CardContent>
            </Card>
          ))
        )}
      </section>
    </div>
  );
}

const CATEGORIES: PrayerCategory[] = ["request", "thanksgiving", "praise", "confession", "intercession", "guidance", "other"];
const CATEGORY_LABELS: Record<PrayerCategory, { en: string; ta: string }> = {
  request: { en: "Request", ta: "விண்ணப்பம்" },
  thanksgiving: { en: "Thanksgiving", ta: "நன்றி" },
  praise: { en: "Praise", ta: "துதி" },
  confession: { en: "Confession", ta: "அறிக்கை" },
  intercession: { en: "For others", ta: "மற்றவர்களுக்காக" },
  guidance: { en: "Guidance", ta: "வழிநடத்துதல்" },
  other: { en: "Other", ta: "மற்றவை" },
};

export function JournalPanel({ lang }: { lang: ContentLanguage }) {
  const userId = useUserId();
  const prayers = usePrayers();
  const [status, setStatus] = useState<"open" | "answered" | "archived">("open");
  const [editing, setEditing] = useState<PrayerJournalRow | "new" | null>(null);
  const [answering, setAnswering] = useState<PrayerJournalRow | null>(null);
  const list = (prayers.data ?? []).filter((p) => p.status === status);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <ToggleGroup type="single" variant="outline" size="sm" value={status} onValueChange={(v) => v && setStatus(v as typeof status)}>
          <ToggleGroupItem value="open">{t(lang, "open")}</ToggleGroupItem>
          <ToggleGroupItem value="answered">{t(lang, "answered")}</ToggleGroupItem>
          <ToggleGroupItem value="archived">{t(lang, "archived")}</ToggleGroupItem>
        </ToggleGroup>
        <Button size="sm" onClick={() => setEditing("new")}>
          <Plus /> {t(lang, "newPrayer")}
        </Button>
      </div>
      {prayers.isLoading && !prayers.data ? (
        <ListSkeleton rows={4} />
      ) : !list.length ? (
        <EmptyState icon={HandHeart} title={lang === "ta" ? "இங்கே ஜெபங்கள் இல்லை" : "No prayers here yet"} description={lang === "ta" ? "உங்கள் ஜெபங்களையும் தேவன் அளித்த பதில்களையும் இங்கே பதிவு செய்யுங்கள்." : "Write down what you're praying for — and remember the answers."} />
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {list.map((p) => (
            <Card key={p.id} size="sm">
              <CardContent className="space-y-2">
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{p.title}</p>
                    <p className="text-xs text-muted-foreground">
                      {CATEGORY_LABELS[p.category][lang]}
                      {p.scripture_ref ? ` · ${p.scripture_ref}` : ""} · {formatRelative(p.created_at, lang)}
                    </p>
                  </div>
                  <Button variant="ghost" size="icon-xs" aria-label="Edit" onClick={() => setEditing(p)}>
                    <Pencil />
                  </Button>
                  <ConfirmDialog
                    trigger={
                      <Button variant="ghost" size="icon-xs" aria-label="Delete">
                        <Trash2 />
                      </Button>
                    }
                    title="Delete this prayer?"
                    onConfirm={async () => {
                      await deletePrayer(getSupabase(), p.id);
                      await refreshBible();
                    }}
                  />
                </div>
                {p.body && <p className="text-sm whitespace-pre-wrap text-muted-foreground">{p.body}</p>}
                {p.status === "answered" && (
                  <div className="rounded-lg bg-positive/10 p-2 text-sm">
                    <p className="text-xs font-medium text-positive">
                      {t(lang, "answered")} · {p.answered_on && formatDate(p.answered_on)}
                    </p>
                    {p.answer_note && <p className="mt-1">{p.answer_note}</p>}
                  </div>
                )}
                {p.status === "open" && (
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={async () => {
                        await markPrayed(getSupabase(), p);
                        await refreshBible();
                      }}
                    >
                      <HandHeart /> {t(lang, "prayed")} {p.prayed_count > 0 && `· ${p.prayed_count}`}
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setAnswering(p)}>
                      <Check /> {t(lang, "markAnswered")}
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
      <PrayerDialog
        lang={lang}
        prayer={editing === "new" ? null : editing}
        open={editing !== null}
        onOpenChange={(o) => !o && setEditing(null)}
        userId={userId}
      />
      <AnswerDialog lang={lang} prayer={answering} onOpenChange={(o) => !o && setAnswering(null)} />
    </div>
  );
}

function PrayerDialog({
  lang,
  prayer,
  open,
  onOpenChange,
  userId,
}: {
  lang: ContentLanguage;
  prayer: PrayerJournalRow | null;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  userId: string | null;
}) {
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [category, setCategory] = useState<PrayerCategory>("request");
  const [scripture, setScripture] = useState("");
  const [busy, setBusy] = useState(false);
  const [seeded, setSeeded] = useState<string | null>(null);

  const key = open ? (prayer?.id ?? "new") : null;
  if (key !== seeded) {
    setSeeded(key);
    setTitle(prayer?.title ?? "");
    setBody(prayer?.body ?? "");
    setCategory(prayer?.category ?? "request");
    setScripture(prayer?.scripture_ref ?? "");
  }

  const save = async () => {
    if (!userId || !title.trim()) return;
    setBusy(true);
    try {
      await savePrayer(
        getSupabase(),
        { user_id: userId, title: title.trim(), body: body.trim() || null, category, scripture_ref: scripture.trim() || null },
        prayer?.id,
      );
      await refreshBible();
      onOpenChange(false);
    } catch (error) {
      toast.error(toErrorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{prayer ? (lang === "ta" ? "ஜெபத்தைத் திருத்து" : "Edit prayer") : t(lang, "newPrayer")}</DialogTitle>
          <DialogDescription>{lang === "ta" ? "உங்கள் ஜெபக் குறிப்பேடு தனிப்பட்டது." : "Your prayer journal is private to you."}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4" lang={lang}>
          <Field id="p-title" label={lang === "ta" ? "தலைப்பு" : "Title"}>
            <Input id="p-title" value={title} onChange={(e) => setTitle(e.target.value)} />
          </Field>
          <Field id="p-cat" label={lang === "ta" ? "வகை" : "Type"}>
            <Select value={category} onValueChange={(v) => setCategory(v as PrayerCategory)}>
              <SelectTrigger id="p-cat" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CATEGORIES.map((c) => (
                  <SelectItem key={c} value={c}>
                    {CATEGORY_LABELS[c][lang]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field id="p-body" label={lang === "ta" ? "ஜெபம்" : "Prayer"}>
            <Textarea id="p-body" rows={5} value={body} onChange={(e) => setBody(e.target.value)} />
          </Field>
          <Field id="p-ref" label={lang === "ta" ? "வேத வசனம் (விருப்பம்)" : "Scripture (optional)"}>
            <Input id="p-ref" placeholder="Philippians 4:6" value={scripture} onChange={(e) => setScripture(e.target.value)} />
          </Field>
        </div>
        <DialogFooter>
          <Button onClick={() => void save()} disabled={busy || !title.trim()}>
            {busy && <Loader2 className="animate-spin" />} {lang === "ta" ? "சேமி" : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function AnswerDialog({ lang, prayer, onOpenChange }: { lang: ContentLanguage; prayer: PrayerJournalRow | null; onOpenChange: (o: boolean) => void }) {
  const [note, setNote] = useState("");
  const [date, setDate] = useState(toISODate());
  const save = async () => {
    if (!prayer) return;
    try {
      await savePrayer(getSupabase(), { user_id: prayer.user_id, title: prayer.title, status: "answered", answered_on: date, answer_note: note.trim() || null }, prayer.id);
      await refreshBible();
      setNote("");
      onOpenChange(false);
      toast.success(lang === "ta" ? "தேவனுக்கு ஸ்தோத்திரம்!" : "Praise God!");
    } catch (error) {
      toast.error(toErrorMessage(error));
    }
  };
  return (
    <Dialog open={prayer !== null} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t(lang, "markAnswered")}</DialogTitle>
          <DialogDescription>{prayer?.title}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4" lang={lang}>
          <Field id="a-date" label={lang === "ta" ? "தேதி" : "Date"}>
            <Input id="a-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <Field id="a-note" label={lang === "ta" ? "தேவன் எப்படி பதிலளித்தார்?" : "How was it answered?"}>
            <Textarea id="a-note" rows={4} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
        </div>
        <DialogFooter>
          <Button onClick={() => void save()}>
            <Check /> {t(lang, "markAnswered")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
