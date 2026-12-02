"use client";

import { useState } from "react";
import { BookOpen, Check, CheckCircle2, Flame, Loader2, Quote, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { StatCard } from "@/components/shared/stat-card";
import { useUserId } from "@/components/providers/auth-provider";
import { refreshBible, useBibleTranslation, useChapter, useReadings, useStreak } from "@/features/bible/hooks";
import { useSettings } from "@/hooks/use-profile";
import { bookName, reference } from "@/lib/bible/books";
import { devotionalOfDay, verseOfDay } from "@/lib/bible/daily";
import { PLAN_BY_ID, planDay } from "@/lib/bible/plans";
import { t } from "@/lib/i18n";
import { getSupabase } from "@/lib/supabase/client";
import { toErrorMessage } from "@/lib/errors";
import { formatDate, toISODate } from "@/lib/format";
import { recordReadings } from "@/services/bible";
import type { ContentLanguage } from "@/types/database";

export function VerseOfDayCard({ lang, compact = false }: { lang: ContentLanguage; compact?: boolean }) {
  const ref = verseOfDay();
  const [translation] = useBibleTranslation(lang);
  const chapter = useChapter(translation, ref.book, ref.chapter);
  const verse = chapter.data?.verses.find((v) => v.number === ref.verse);
  return (
    <Card className="relative overflow-hidden">
      <div aria-hidden className="pointer-events-none absolute -top-10 -right-10 size-40 rounded-full bg-primary/10 blur-2xl" />
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-sm font-semibold">
          <Quote className="size-4 text-primary" /> {t(lang, "verseOfDay")}
        </CardTitle>
        {!compact && <CardDescription>{formatDate(new Date(), { weekday: "long", day: "numeric", month: "long" }, lang === "ta" ? "ta-IN" : "en-IN")}</CardDescription>}
      </CardHeader>
      <CardContent>
        {chapter.isLoading && !chapter.data ? (
          <div className="space-y-2">
            <Skeleton className="h-5 w-full" />
            <Skeleton className="h-5 w-2/3" />
          </div>
        ) : verse ? (
          <blockquote lang={lang} className={lang === "ta" ? "text-base leading-8" : "text-lg leading-relaxed font-medium"}>
            “{verse.text}”
          </blockquote>
        ) : (
          <p className="text-sm text-muted-foreground">{t(lang, "couldNotLoad")}</p>
        )}
        <p className="mt-3 text-sm font-medium text-primary" lang={lang}>
          — {reference(ref.book, ref.chapter, ref.verse, lang)}
          <span className="ml-2 text-xs font-normal text-muted-foreground">{chapter.data?.translation.name}</span>
        </p>
      </CardContent>
    </Card>
  );
}

export function DevotionalCard({ lang }: { lang: ContentLanguage }) {
  const d = devotionalOfDay();
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-sm font-semibold">
          <Sparkles className="size-4 text-primary" /> {t(lang, "devotional")}
        </CardTitle>
        <CardDescription lang={lang}>{reference(d.ref.book, d.ref.chapter, d.ref.verse, lang)}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4" lang={lang}>
        <h3 className="text-base font-semibold">{d.title[lang]}</h3>
        <p className="text-sm leading-relaxed text-muted-foreground">{d.reflection[lang]}</p>
        <div className="rounded-lg bg-muted/60 p-3">
          <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{t(lang, "reflect")}</p>
          <p className="mt-1 text-sm">{d.question[lang]}</p>
        </div>
        <div className="rounded-lg border-l-4 border-primary/60 bg-accent/30 p-3">
          <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{t(lang, "pray")}</p>
          <p className="mt-1 text-sm italic">{d.prayer[lang]}</p>
        </div>
      </CardContent>
    </Card>
  );
}

/** Today's reading from the active plan, with links into the reader and "mark done". */
export function TodayReadingCard({ lang, onOpen, onChoosePlan }: { lang: ContentLanguage; onOpen: (book: string, chapter: number) => void; onChoosePlan: () => void }) {
  const userId = useUserId();
  const { settings } = useSettings();
  const [translation] = useBibleTranslation(lang);
  const plan = settings?.bible_plan_id ? PLAN_BY_ID.get(settings.bible_plan_id) : undefined;
  const readings = useReadings(plan?.id);
  const [busy, setBusy] = useState(false);
  const today = toISODate();

  if (!plan || !settings?.bible_plan_started_on) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm font-semibold">
            <BookOpen className="size-4 text-primary" /> {t(lang, "todaysReading")}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground" lang={lang}>{t(lang, "noPlan")}</p>
          <Button size="sm" onClick={onChoosePlan}>{t(lang, "choosePlan")}</Button>
        </CardContent>
      </Card>
    );
  }

  const day = planDay(plan, settings.bible_plan_started_on, today);
  const read = new Set((readings.data ?? []).map((r) => `${r.book_id}:${r.chapter}`));
  const portions = plan.portions(day);
  const all = portions.flatMap((p) => p.chapters);
  const done = all.every((c) => read.has(`${c.book}:${c.chapter}`));
  const completedDays = Array.from({ length: plan.days }, (_, i) => i + 1).filter((d) =>
    plan.portions(d).every((p) => p.chapters.every((c) => read.has(`${c.book}:${c.chapter}`))),
  ).length;

  const markDay = async () => {
    if (!userId) return;
    setBusy(true);
    try {
      await recordReadings(
        getSupabase(),
        userId,
        all.map((c) => ({ translation_id: translation, book_id: c.book, chapter: c.chapter, plan_id: plan.id, plan_day: day, read_on: today })),
      );
      await refreshBible();
      toast.success(t(lang, "dayDone"));
    } catch (error) {
      toast.error(toErrorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-sm font-semibold">
          <BookOpen className="size-4 text-primary" /> {t(lang, "todaysReading")}
        </CardTitle>
        <CardDescription lang={lang}>
          {plan.name[lang]} · {t(lang, "day")} {day} {t(lang, "of")} {plan.days}
        </CardDescription>
        <CardAction>{done && <Badge className="bg-positive/15 text-positive"><CheckCircle2 className="size-3" /> {t(lang, "dayDone")}</Badge>}</CardAction>
      </CardHeader>
      <CardContent className="space-y-4">
        {portions.map((portion) => (
          <div key={portion.label.en} className="space-y-1.5">
            <p className="text-xs font-medium text-muted-foreground" lang={lang}>{portion.label[lang]}</p>
            <div className="flex flex-wrap gap-2">
              {portion.chapters.map((c) => {
                const isRead = read.has(`${c.book}:${c.chapter}`);
                return (
                  <Button key={`${c.book}${c.chapter}`} size="sm" variant={isRead ? "secondary" : "outline"} onClick={() => onOpen(c.book, c.chapter)} lang={lang}>
                    {isRead && <Check className="text-positive" />} {bookName(c.book, lang)} {c.chapter}
                  </Button>
                );
              })}
            </div>
          </div>
        ))}
        <div className="space-y-1">
          <Progress value={(completedDays / plan.days) * 100} className="h-1.5" aria-label="Plan progress" />
          <p className="text-[11px] text-muted-foreground">
            {completedDays} / {plan.days} {t(lang, "days")}
          </p>
        </div>
        {!done && (
          <Button onClick={() => void markDay()} disabled={busy} className="w-full sm:w-auto">
            {busy ? <Loader2 className="animate-spin" /> : <Check />} {t(lang, "markDayRead")}
          </Button>
        )}
      </CardContent>
    </Card>
  );
}

export function StreakStats({ lang }: { lang: ContentLanguage }) {
  const streak = useStreak(toISODate());
  const s = streak.data;
  const loading = streak.isLoading && !s;
  return (
    <div className="grid grid-cols-3 gap-3">
      <StatCard label={t(lang, "streak")} value={`${s?.current_streak ?? 0}`} hint={t(lang, "days")} icon={Flame} tone={s?.read_today ? "positive" : "warning"} loading={loading} />
      <StatCard label={t(lang, "longest")} value={`${s?.longest_streak ?? 0}`} hint={t(lang, "days")} loading={loading} />
      <StatCard label={t(lang, "daysRead")} value={`${s?.total_days ?? 0}`} loading={loading} />
    </div>
  );
}

export function ReadingHistory({ lang, onOpen }: { lang: ContentLanguage; onOpen: (book: string, chapter: number) => void }) {
  const readings = useReadings();
  const items = readings.data ?? [];
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm font-semibold">{t(lang, "readingHistory")}</CardTitle>
      </CardHeader>
      <CardContent>
        {!items.length ? (
          <p className="text-sm text-muted-foreground">—</p>
        ) : (
          <ul className="divide-y divide-border">
            {items.slice(0, 12).map((r) => (
              <li key={r.id}>
                <button type="button" onClick={() => onOpen(r.book_id, r.chapter)} className="flex w-full items-center justify-between py-2 text-left text-sm hover:text-primary" lang={lang}>
                  <span>
                    {bookName(r.book_id, lang)} {r.chapter}
                  </span>
                  <span className="text-xs text-muted-foreground">{formatDate(r.read_on, { day: "numeric", month: "short" }, lang === "ta" ? "ta-IN" : "en-IN")}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
