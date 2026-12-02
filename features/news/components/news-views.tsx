"use client";

import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Bookmark, Loader2, Newspaper, RefreshCw, Search } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { LanguageToggle } from "@/components/shared/language-toggle";
import { CardGridSkeleton } from "@/components/shared/loading";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState, ErrorState } from "@/components/shared/states";
import { NewsCard } from "@/features/news/components/news-card";
import { refreshNewsCache, useLastRun, useNews, useSavedNews } from "@/features/news/hooks";
import { t, useContentLanguage, type StringKey } from "@/lib/i18n";
import { getSupabase } from "@/lib/supabase/client";
import { toErrorMessage } from "@/lib/errors";
import { formatRelative } from "@/lib/format";
import { cn } from "@/lib/utils";
import { refreshNews } from "@/services/news";
import type { ContentLanguage, NewsArticleRow, NewsCategory, NewsFeed, SavedNewsRow } from "@/types/database";

function RefreshButton({ feed, lang }: { feed: NewsFeed; lang: ContentLanguage }) {
  const [busy, setBusy] = useState(false);
  const run = useLastRun(feed, lang);
  const refresh = async () => {
    setBusy(true);
    try {
      const result = await refreshNews(getSupabase(), feed, lang);
      if ("skipped" in result && result.skipped) toast.info(lang === "ta" ? "சமீபத்தில் புதுப்பிக்கப்பட்டது" : "Already up to date — refreshed in the last 10 minutes.");
      else toast.success(lang === "ta" ? `${result.inserted ?? 0} புதிய செய்திகள்` : `${result.inserted ?? 0} new articles`);
      await refreshNewsCache();
    } catch (error) {
      toast.error(toErrorMessage(error));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex items-center gap-2">
      {run.data && (
        <span className="hidden text-xs text-muted-foreground sm:inline">
          {t(lang, "updated")} {formatRelative(run.data.finished_at ?? run.data.started_at, lang)}
        </span>
      )}
      <Button variant="outline" onClick={() => void refresh()} disabled={busy}>
        {busy ? <Loader2 className="animate-spin" /> : <RefreshCw />} {t(lang, "refresh")}
      </Button>
    </div>
  );
}

function SavedList({ items, lang }: { items: SavedNewsRow[]; lang: ContentLanguage }) {
  if (!items.length) {
    return <EmptyState icon={Bookmark} title={lang === "ta" ? "சேமித்த செய்திகள் இல்லை" : "No bookmarks yet"} description={lang === "ta" ? "செய்திகளைச் சேமிக்க புக்மார்க் குறியைத் தட்டுங்கள்." : "Tap the bookmark icon on any story to keep it here — even after it leaves the feed."} />;
  }
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {items.map((s) => (
        <NewsCard
          key={s.id}
          saved
          article={{
            id: s.article_id ?? s.id,
            feed: s.feed ?? "general",
            category: (s.category as NewsCategory) ?? "india",
            language: s.language ?? "en",
            url: s.url,
            url_hash: s.id,
            title: s.title,
            title_hash: s.id,
            description: s.description,
            image_url: s.image_url,
            source_name: s.source_name ?? "",
            source_url: null,
            ai_topics: [],
            trend_score: 0,
            published_at: s.published_at,
            fetched_at: s.created_at,
          }}
        />
      ))}
    </div>
  );
}

function ArticleGrid({ articles, savedUrls, lang, showTopics }: { articles: NewsArticleRow[]; savedUrls: Set<string>; lang: ContentLanguage; showTopics?: boolean }) {
  if (!articles.length) return <EmptyState icon={Newspaper} title={t(lang, "noNews")} />;
  const [lead, ...rest] = articles;
  return (
    <div className="space-y-3">
      {lead.image_url ? (
        <Card className="overflow-hidden">
          <div className="grid md:grid-cols-2">
            {/* eslint-disable-next-line @next/next/no-img-element -- third-party news thumbnail */}
            <img src={lead.image_url} alt="" referrerPolicy="no-referrer" className="aspect-video size-full object-cover" />
            <CardContent className="flex flex-col justify-center gap-3 py-4">
              <Badge variant="secondary" className="w-fit">{lead.source_name}</Badge>
              <a href={lead.url} target="_blank" rel="noopener noreferrer" className="hover:underline" lang={lead.language}>
                <h2 className="text-lg font-semibold leading-snug">{lead.title}</h2>
              </a>
              {lead.description && <p className="line-clamp-4 text-sm text-muted-foreground" lang={lead.language}>{lead.description}</p>}
              <p className="text-xs text-muted-foreground">{formatRelative(lead.published_at ?? lead.fetched_at, lang)}</p>
            </CardContent>
          </div>
        </Card>
      ) : (
        <NewsCard article={lead} saved={savedUrls.has(lead.url)} showTopics={showTopics} />
      )}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {rest.map((a) => (
          <NewsCard key={a.id} article={a} saved={savedUrls.has(a.url)} showTopics={showTopics} />
        ))}
      </div>
    </div>
  );
}

const CATEGORIES: Array<NewsCategory | "all"> = ["all", "india", "world", "technology", "business", "science"];

export function DailyNewsView() {
  const params = useSearchParams();
  const [lang, setLang] = useContentLanguage();
  const initial = params.get("category") as NewsCategory | null;
  const [category, setCategory] = useState<NewsCategory | "all" | "saved">(initial && CATEGORIES.includes(initial) ? initial : "all");
  const [search, setSearch] = useState("");
  const deferred = useDeferredValue(search);
  const news = useNews({ feed: "general", language: lang, category: category === "saved" ? "all" : category, search: deferred, limit: 60 });
  const saved = useSavedNews("general");
  const savedUrls = useMemo(() => new Set((saved.data ?? []).map((s) => s.url)), [saved.data]);

  return (
    <div lang={lang}>
      <PageHeader title={t(lang, "news")} description={t(lang, "newsDescription")} actions={<><LanguageToggle value={lang} onChange={setLang} /><RefreshButton feed="general" lang={lang} /></>} />
      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center">
        <Tabs value={category} onValueChange={(v) => setCategory(v as typeof category)} className="min-w-0 overflow-x-auto">
          <TabsList>
            {CATEGORIES.map((c) => (
              <TabsTrigger key={c} value={c}>
                {t(lang, c as StringKey)}
              </TabsTrigger>
            ))}
            <TabsTrigger value="saved">
              <Bookmark className="size-3.5" /> {t(lang, "bookmarks")}
            </TabsTrigger>
          </TabsList>
        </Tabs>
        {category !== "saved" && (
          <div className="relative lg:ml-auto lg:w-72">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t(lang, "search")} className="pl-8" aria-label={t(lang, "search")} />
          </div>
        )}
      </div>
      {category === "saved" ? (
        <SavedList items={saved.data ?? []} lang={lang} />
      ) : news.error && !news.data ? (
        <ErrorState error={news.error} onRetry={() => void news.mutate()} />
      ) : news.isLoading && !news.data ? (
        <CardGridSkeleton count={9} />
      ) : (
        <ArticleGrid articles={news.data ?? []} savedUrls={savedUrls} lang={lang} />
      )}
    </div>
  );
}

const AI_SECTIONS: Array<{ key: string; label: StringKey; topic: string | null; sort: "latest" | "trending" }> = [
  { key: "trending", label: "trending", topic: null, sort: "trending" },
  { key: "latest", label: "latest", topic: null, sort: "latest" },
  { key: "releases", label: "releases", topic: "releases", sort: "latest" },
  { key: "research", label: "research", topic: "research", sort: "latest" },
  { key: "launches", label: "launches", topic: "tools", sort: "latest" },
  { key: "devtools", label: "devtools", topic: "devtools", sort: "latest" },
];

const COMPANIES = [
  { topic: "openai", label: "OpenAI" },
  { topic: "google", label: "Google DeepMind" },
  { topic: "anthropic", label: "Anthropic" },
  { topic: "meta", label: "Meta AI" },
  { topic: "microsoft", label: "Microsoft AI" },
  { topic: "open_source", label: "Open-source LLMs" },
];

export function AiNewsView() {
  const [lang, setLang] = useContentLanguage();
  const [section, setSection] = useState("trending");
  const [company, setCompany] = useState<string | null>(null);
  const current = AI_SECTIONS.find((s) => s.key === section) ?? AI_SECTIONS[0];
  const news = useNews({ feed: "ai", language: lang, topic: company ?? current.topic, sort: current.sort, limit: 60 });
  const saved = useSavedNews("ai");
  const savedUrls = useMemo(() => new Set((saved.data ?? []).map((s) => s.url)), [saved.data]);

  useEffect(() => {
    if (section === "saved") queueMicrotask(() => setCompany(null));
  }, [section]);

  return (
    <div lang={lang}>
      <PageHeader title={t(lang, "aiNews")} description={t(lang, "aiNewsDescription")} actions={<><LanguageToggle value={lang} onChange={setLang} /><RefreshButton feed="ai" lang={lang} /></>} />
      <Tabs value={section} onValueChange={setSection} className="overflow-x-auto">
        <TabsList>
          {AI_SECTIONS.map((s) => (
            <TabsTrigger key={s.key} value={s.key}>
              {t(lang, s.label)}
            </TabsTrigger>
          ))}
          <TabsTrigger value="saved">
            <Bookmark className="size-3.5" /> {t(lang, "bookmarks")}
          </TabsTrigger>
        </TabsList>
      </Tabs>
      {section !== "saved" && (
        <div className="my-4 flex flex-wrap gap-2" role="group" aria-label="Filter by company">
          {COMPANIES.map((c) => (
            <button
              key={c.topic}
              type="button"
              aria-pressed={company === c.topic}
              onClick={() => setCompany(company === c.topic ? null : c.topic)}
              className={cn(
                "rounded-full border px-3 py-1 text-xs transition-colors",
                company === c.topic ? "border-primary/50 bg-accent text-accent-foreground" : "border-border text-muted-foreground hover:bg-muted",
              )}
            >
              {c.label}
            </button>
          ))}
        </div>
      )}
      {lang === "ta" && section !== "saved" && (
        <p className="mb-3 text-xs text-muted-foreground">தமிழ் AI செய்திகள் Google News மூலம் தொகுக்கப்படுகின்றன; ஆங்கிலத்தில் அதிகமான மூலங்கள் உள்ளன.</p>
      )}
      {section === "saved" ? (
        <SavedList items={saved.data ?? []} lang={lang} />
      ) : news.error && !news.data ? (
        <ErrorState error={news.error} onRetry={() => void news.mutate()} />
      ) : news.isLoading && !news.data ? (
        <CardGridSkeleton count={9} />
      ) : (
        <ArticleGrid articles={news.data ?? []} savedUrls={savedUrls} lang={lang} showTopics />
      )}
    </div>
  );
}
