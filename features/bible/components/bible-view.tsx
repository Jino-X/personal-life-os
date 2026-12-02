"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { LanguageToggle } from "@/components/shared/language-toggle";
import { PageHeader } from "@/components/shared/page-header";
import { JournalPanel, PlansPanel, SavedPanel } from "@/features/bible/components/bible-panels";
import { BibleReader } from "@/features/bible/components/bible-reader";
import { DevotionalCard, ReadingHistory, StreakStats, TodayReadingCard, VerseOfDayCard } from "@/features/bible/components/bible-today";
import { useSettings } from "@/hooks/use-profile";
import { BOOK_BY_ID } from "@/lib/bible/books";
import { PLAN_BY_ID, planChapters, planDay } from "@/lib/bible/plans";
import { t, useContentLanguage } from "@/lib/i18n";
import { toISODate } from "@/lib/format";

const TABS = ["today", "read", "plans", "saved", "journal"] as const;
type Tab = (typeof TABS)[number];

export function BibleView() {
  const router = useRouter();
  const params = useSearchParams();
  const [lang, setLang] = useContentLanguage();
  const { settings } = useSettings();
  const tabParam = params.get("tab") as Tab | null;
  const tab: Tab = tabParam && TABS.includes(tabParam) ? tabParam : "today";
  const bookParam = params.get("book");
  const book = bookParam && BOOK_BY_ID.has(bookParam) ? bookParam : "JHN";
  const chapter = Math.min(Math.max(Number(params.get("chapter")) || 1, 1), BOOK_BY_ID.get(book)?.chapters ?? 1);

  const go = (next: Partial<{ tab: Tab; book: string; chapter: number }>) => {
    const search = new URLSearchParams(params.toString());
    if (next.tab) search.set("tab", next.tab);
    if (next.book) search.set("book", next.book);
    if (next.chapter) search.set("chapter", String(next.chapter));
    router.replace(`/bible?${search.toString()}`, { scroll: false });
  };
  const open = (b: string, c: number) => {
    go({ tab: "read", book: b, chapter: c });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // Tag readings with the plan when the open chapter belongs to today's portion.
  const plan = settings?.bible_plan_id ? PLAN_BY_ID.get(settings.bible_plan_id) : undefined;
  const day = plan && settings?.bible_plan_started_on ? planDay(plan, settings.bible_plan_started_on, toISODate()) : null;
  const inPlan = plan && day ? planChapters(plan, day).some((c) => c.book === book && c.chapter === chapter) : false;

  return (
    <div lang={lang}>
      <PageHeader title={t(lang, "bible")} description={t(lang, "bibleDescription")} actions={<LanguageToggle value={lang} onChange={setLang} />} />
      <Tabs value={tab} onValueChange={(v) => go({ tab: v as Tab })}>
        <TabsList className="w-full justify-start overflow-x-auto sm:w-auto">
          {TABS.map((key) => (
            <TabsTrigger key={key} value={key}>
              {t(lang, key === "journal" ? "journal" : key)}
            </TabsTrigger>
          ))}
        </TabsList>

        <TabsContent value="today" className="mt-4 space-y-4">
          <StreakStats lang={lang} />
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="space-y-4">
              <VerseOfDayCard lang={lang} />
              <TodayReadingCard lang={lang} onOpen={open} onChoosePlan={() => go({ tab: "plans" })} />
            </div>
            <div className="space-y-4">
              <DevotionalCard lang={lang} />
              <ReadingHistory lang={lang} onOpen={open} />
            </div>
          </div>
        </TabsContent>

        <TabsContent value="read" className="mt-4">
          <BibleReader lang={lang} book={book} chapter={chapter} onNavigate={(b, c) => go({ book: b, chapter: c })} plan={inPlan && plan && day ? { id: plan.id, day } : null} />
        </TabsContent>

        <TabsContent value="plans" className="mt-4">
          <PlansPanel lang={lang} />
        </TabsContent>

        <TabsContent value="saved" className="mt-4">
          <SavedPanel lang={lang} onOpen={open} />
        </TabsContent>

        <TabsContent value="journal" className="mt-4">
          <JournalPanel lang={lang} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
