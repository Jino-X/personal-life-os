"use client";

import { useState } from "react";
import { BookmarkPlus, Check, ChevronLeft, ChevronRight, Copy, Loader2, NotebookPen, Star } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { ErrorState } from "@/components/shared/states";
import { useUserId } from "@/components/providers/auth-provider";
import { refreshBible, useBibleTranslation, useChapter, useFavorites, useReadings, useTranslations } from "@/features/bible/hooks";
import { BOOKS, BOOK_BY_ID, bookName, reference } from "@/lib/bible/books";
import { t } from "@/lib/i18n";
import { getSupabase } from "@/lib/supabase/client";
import { toErrorMessage } from "@/lib/errors";
import { toISODate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { recordReadings, saveFavorite, saveNote, type BibleChapter } from "@/services/bible";
import type { ContentLanguage } from "@/types/database";

export function TranslationSelect({ lang, value, onChange }: { lang: ContentLanguage; value: string; onChange: (id: string) => void }) {
  const translations = useTranslations();
  const list = (translations.data ?? []).filter((x) => x.language === lang);
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className="w-full sm:w-64" aria-label={t(lang, "translation")}>
        <SelectValue placeholder={value} />
      </SelectTrigger>
      <SelectContent className="max-h-80">
        <SelectGroup>
          <SelectLabel>{lang === "ta" ? "தமிழ் மொழிபெயர்ப்புகள்" : "English translations"}</SelectLabel>
          {list.length === 0 && <SelectItem value={value}>{value}</SelectItem>}
          {list.map((tr) => (
            <SelectItem key={tr.id} value={tr.id} lang={tr.language}>
              {tr.name}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  );
}

export function BibleReader({
  lang,
  book,
  chapter,
  onNavigate,
  plan,
}: {
  lang: ContentLanguage;
  book: string;
  chapter: number;
  onNavigate: (book: string, chapter: number) => void;
  plan?: { id: string; day: number } | null;
}) {
  const userId = useUserId();
  const [translation, setTranslation] = useBibleTranslation(lang);
  const [otherTranslation] = useBibleTranslation(lang === "en" ? "ta" : "en");
  const [parallel, setParallel] = useState(false);
  const primary = useChapter(translation, book, chapter);
  const secondary = useChapter(parallel ? otherTranslation : null, book, chapter);
  const readings = useReadings();
  const favorites = useFavorites();
  const translations = useTranslations();
  const today = toISODate();
  const readToday = (readings.data ?? []).some((r) => r.book_id === book && r.chapter === chapter && r.read_on === today);
  const meta = BOOK_BY_ID.get(book);
  const [marking, setMarking] = useState(false);
  const [noteFor, setNoteFor] = useState<number | null>(null);
  const [noteText, setNoteText] = useState("");
  const licence = translations.data?.find((x) => x.id === translation);

  const markRead = async () => {
    if (!userId) return;
    setMarking(true);
    try {
      await recordReadings(getSupabase(), userId, [
        { translation_id: translation, book_id: book, chapter, read_on: today, plan_id: plan?.id ?? null, plan_day: plan?.day ?? null },
      ]);
      await refreshBible();
      toast.success(lang === "ta" ? "வாசிப்பு பதிவு செய்யப்பட்டது" : "Marked as read");
    } catch (error) {
      toast.error(toErrorMessage(error));
    } finally {
      setMarking(false);
    }
  };

  const favorite = async (verse: { number: number; text: string }, data: BibleChapter) => {
    if (!userId) return;
    try {
      await saveFavorite(getSupabase(), {
        user_id: userId,
        translation_id: translation,
        language: lang,
        book_id: book,
        chapter,
        verse_start: verse.number,
        reference: reference(book, chapter, verse.number, lang),
        text_snapshot: verse.text,
      });
      await refreshBible();
      toast.success(lang === "ta" ? "வசனம் சேமிக்கப்பட்டது" : "Verse saved");
    } catch (error) {
      toast.error(toErrorMessage(error));
    }
    void data;
  };

  const saveVerseNote = async () => {
    if (!userId || noteFor === null || !noteText.trim()) return;
    try {
      await saveNote(getSupabase(), { user_id: userId, book_id: book, chapter, verse: noteFor, translation_id: translation, body: noteText.trim() });
      await refreshBible();
      setNoteFor(null);
      setNoteText("");
      toast.success(lang === "ta" ? "குறிப்பு சேமிக்கப்பட்டது" : "Note saved");
    } catch (error) {
      toast.error(toErrorMessage(error));
    }
  };

  const isFavorite = (verse: number) =>
    (favorites.data ?? []).some((f) => f.book_id === book && f.chapter === chapter && f.verse_start === verse && f.translation_id === translation);

  const renderChapter = (data: BibleChapter | undefined, loading: boolean, error: unknown, language: ContentLanguage, interactive: boolean) => {
    if (error && !data) return <ErrorState error={error} title={t(lang, "couldNotLoad")} onRetry={() => void primary.mutate()} />;
    if (loading && !data) {
      return (
        <div className="space-y-3">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-5 w-full" />
          ))}
        </div>
      );
    }
    if (!data) return null;
    return (
      <article lang={language} className={cn("space-y-1 leading-relaxed", language === "ta" ? "text-[15px] leading-8" : "text-base leading-7")}>
        {data.verses.map((verse) => {
          const heading = data.headings.find((h) => h.beforeVerse === verse.number);
          const fav = interactive && isFavorite(verse.number);
          const content = (
            <span className={cn("rounded-sm transition-colors", interactive && "cursor-pointer hover:bg-accent/60", fav && "bg-warning/15")}>
              <sup className="mr-1 text-[0.65em] font-semibold text-primary">{verse.number}</sup>
              {verse.text}{" "}
            </span>
          );
          return (
            <span key={verse.number}>
              {heading && <h3 className="mt-5 mb-2 block text-sm font-semibold text-muted-foreground">{heading.text}</h3>}
              {interactive ? (
                <Popover>
                  <PopoverTrigger asChild>
                    <button type="button" className="inline text-left">
                      {content}
                    </button>
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-1" align="start">
                    <div className="flex gap-1">
                      <Button size="sm" variant="ghost" onClick={() => void favorite(verse, data)}>
                        <Star className={cn(fav && "fill-warning text-warning")} /> {t(lang, "favorite")}
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => { setNoteFor(verse.number); setNoteText(""); }}>
                        <NotebookPen /> {t(lang, "addNote")}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          void navigator.clipboard
                            .writeText(`${verse.text} — ${reference(book, chapter, verse.number, language)} (${data.translation.name})`)
                            .then(() => toast.success(lang === "ta" ? "நகலெடுக்கப்பட்டது" : "Copied"))
                        }
                      >
                        <Copy /> {t(lang, "copy")}
                      </Button>
                    </div>
                  </PopoverContent>
                </Popover>
              ) : (
                content
              )}
            </span>
          );
        })}
      </article>
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
        <TranslationSelect lang={lang} value={translation} onChange={setTranslation} />
        <Select value={book} onValueChange={(v) => onNavigate(v, 1)}>
          <SelectTrigger className="w-full sm:w-56" aria-label={t(lang, "book")}>
            <SelectValue>{bookName(book, lang)}</SelectValue>
          </SelectTrigger>
          <SelectContent className="max-h-80">
            {(["OT", "NT"] as const).map((testament) => (
              <SelectGroup key={testament}>
                <SelectLabel>{testament === "OT" ? (lang === "ta" ? "பழைய ஏற்பாடு" : "Old Testament") : lang === "ta" ? "புதிய ஏற்பாடு" : "New Testament"}</SelectLabel>
                {BOOKS.filter((b) => b.testament === testament).map((b) => (
                  <SelectItem key={b.id} value={b.id}>
                    {b[lang]}
                  </SelectItem>
                ))}
              </SelectGroup>
            ))}
          </SelectContent>
        </Select>
        <Select value={String(chapter)} onValueChange={(v) => onNavigate(book, Number(v))}>
          <SelectTrigger className="w-28" aria-label={t(lang, "chapter")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent className="max-h-72">
            {Array.from({ length: meta?.chapters ?? 1 }, (_, i) => (
              <SelectItem key={i + 1} value={String(i + 1)}>
                {i + 1}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <label className="flex items-center gap-2 text-sm lg:ml-auto">
          <Switch checked={parallel} onCheckedChange={setParallel} /> {t(lang, "parallel")}
        </label>
      </div>

      <div className="flex items-center justify-between gap-2">
        <h2 className="text-xl font-semibold" lang={lang}>
          {bookName(book, lang)} {chapter}
        </h2>
        <Button variant={readToday ? "secondary" : "default"} onClick={() => void markRead()} disabled={marking || readToday}>
          {marking ? <Loader2 className="animate-spin" /> : <Check />} {readToday ? t(lang, "chapterRead") : t(lang, "markChapterRead")}
        </Button>
      </div>

      <div className={cn("grid gap-6", parallel && "lg:grid-cols-2")}>
        <div>{renderChapter(primary.data, primary.isLoading, primary.error, lang, true)}</div>
        {parallel && <div className="border-t pt-4 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-6">{renderChapter(secondary.data, secondary.isLoading, secondary.error, lang === "en" ? "ta" : "en", false)}</div>}
      </div>

      <div className="flex items-center justify-between border-t pt-4">
        <Button variant="outline" disabled={!primary.data?.previous} onClick={() => primary.data?.previous && onNavigate(primary.data.previous.book, primary.data.previous.chapter)}>
          <ChevronLeft /> {t(lang, "previous")}
        </Button>
        <p className="hidden text-center text-[11px] text-muted-foreground sm:block">
          {primary.data?.translation.name}
          {primary.data?.copyright ? ` · ${primary.data.copyright}` : ""}
          {licence?.licenseUrl && (
            <>
              {" · "}
              <a href={licence.licenseUrl} target="_blank" rel="noopener noreferrer" className="underline">
                {t(lang, "licence")}
              </a>
            </>
          )}
        </p>
        <Button variant="outline" disabled={!primary.data?.next} onClick={() => primary.data?.next && onNavigate(primary.data.next.book, primary.data.next.chapter)}>
          {t(lang, "next")} <ChevronRight />
        </Button>
      </div>

      <Dialog open={noteFor !== null} onOpenChange={(o) => !o && setNoteFor(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{noteFor !== null && reference(book, chapter, noteFor, lang)}</DialogTitle>
            <DialogDescription>{t(lang, "addNote")}</DialogDescription>
          </DialogHeader>
          <Textarea rows={5} value={noteText} onChange={(e) => setNoteText(e.target.value)} autoFocus lang={lang} aria-label={t(lang, "addNote")} />
          <DialogFooter>
            <Button onClick={() => void saveVerseNote()} disabled={!noteText.trim()}>
              <BookmarkPlus /> {t(lang, "addNote")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
