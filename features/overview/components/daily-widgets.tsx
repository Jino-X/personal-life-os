"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Cpu, Newspaper } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ListSkeleton } from "@/components/shared/loading";
import { EmptyState } from "@/components/shared/states";
import { TodayReadingCard, VerseOfDayCard } from "@/features/bible/components/bible-today";
import { useNews } from "@/features/news/hooks";
import { t, useContentLanguage } from "@/lib/i18n";
import { formatRelative } from "@/lib/format";
import type { NewsFeed } from "@/types/database";

function Headlines({ feed }: { feed: NewsFeed }) {
  const [lang] = useContentLanguage();
  const news = useNews({ feed, language: lang, sort: feed === "ai" ? "trending" : "latest", limit: 5 });
  const Icon = feed === "ai" ? Cpu : Newspaper;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-sm font-semibold">
          <Icon className="size-4 text-primary" /> {feed === "ai" ? t(lang, "aiNews") : lang === "ta" ? "இன்றைய முக்கியச் செய்திகள்" : "Today's trending headlines"}
        </CardTitle>
        <CardAction>
          <Button variant="ghost" size="sm" asChild>
            <Link href={feed === "ai" ? "/ai-news" : "/news"}>
              {lang === "ta" ? "மேலும்" : "More"} <ArrowRight />
            </Link>
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent>
        {news.isLoading && !news.data ? (
          <ListSkeleton rows={4} />
        ) : !news.data?.length ? (
          <EmptyState icon={Icon} title={t(lang, "noNews")} className="py-6" />
        ) : (
          <ul className="divide-y divide-border">
            {news.data.map((a) => (
              <li key={a.id} className="py-2.5">
                <a href={a.url} target="_blank" rel="noopener noreferrer" className="line-clamp-2 text-sm font-medium hover:underline" lang={a.language}>
                  {a.title}
                </a>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  {a.source_name} · {formatRelative(a.published_at ?? a.fetched_at, lang)}
                </p>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

export function DailyWidgets() {
  const router = useRouter();
  const [lang] = useContentLanguage();
  return (
    <div className="grid gap-4 lg:grid-cols-2" lang={lang}>
      <Headlines feed="general" />
      <Headlines feed="ai" />
      <VerseOfDayCard lang={lang} compact />
      <TodayReadingCard
        lang={lang}
        onOpen={(book, chapter) => router.push(`/bible?tab=read&book=${book}&chapter=${chapter}`)}
        onChoosePlan={() => router.push("/bible?tab=plans")}
      />
    </div>
  );
}
