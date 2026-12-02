"use client";

import { useEffect, useState } from "react";
import { Bookmark, BookmarkCheck, ExternalLink, Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useUserId } from "@/components/providers/auth-provider";
import { refreshNewsCache } from "@/features/news/hooks";
import { summarize } from "@/lib/ai/summarize";
import { summaryGet, summarySet } from "@/lib/idb";
import { t } from "@/lib/i18n";
import { getSupabase } from "@/lib/supabase/client";
import { toErrorMessage } from "@/lib/errors";
import { formatRelative } from "@/lib/format";
import { cn } from "@/lib/utils";
import { saveArticle, unsaveArticle } from "@/services/news";
import { useAiStore } from "@/stores/ai-store";
import type { NewsArticleRow } from "@/types/database";

const TOPIC_LABELS: Record<string, string> = {
  openai: "OpenAI",
  google: "Google DeepMind",
  anthropic: "Anthropic",
  meta: "Meta AI",
  microsoft: "Microsoft",
  open_source: "Open source",
  research: "Research",
  releases: "Release",
  tools: "Launch",
  devtools: "Dev tools",
};

export function NewsCard({
  article,
  saved,
  compact = false,
  showTopics = false,
}: {
  article: NewsArticleRow;
  saved: boolean;
  compact?: boolean;
  showTopics?: boolean;
}) {
  const userId = useUserId();
  const ai = useAiStore();
  const [summary, setSummary] = useState<string | null>(null);
  const [summarizing, setSummarizing] = useState(false);
  const [busy, setBusy] = useState(false);
  const lang = article.language;

  useEffect(() => {
    let cancelled = false;
    summaryGet(`news:${article.url_hash}`).then((s) => !cancelled && s && setSummary(s.summary));
    return () => {
      cancelled = true;
    };
  }, [article.url_hash]);

  const toggleSave = async () => {
    if (!userId) return;
    setBusy(true);
    try {
      if (saved) await unsaveArticle(getSupabase(), article.url);
      else await saveArticle(getSupabase(), userId, article);
      await refreshNewsCache();
    } catch (error) {
      toast.error(toErrorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const makeSummary = async () => {
    const text = [article.title, article.description].filter(Boolean).join(". ");
    setSummarizing(true);
    try {
      const result = await summarize(text, { useAi: ai.enabled, modelId: ai.modelId, ensureModel: ai.ensureLoaded, language: lang });
      setSummary(result.summary);
      await summarySet(`news:${article.url_hash}`, result.summary, result.model);
    } finally {
      setSummarizing(false);
    }
  };

  return (
    <Card size="sm" className="group animate-fade-in overflow-hidden">
      {!compact && article.image_url && (
        // eslint-disable-next-line @next/next/no-img-element -- third-party news thumbnails
        <img src={article.image_url} alt="" loading="lazy" referrerPolicy="no-referrer" className="aspect-[16/9] w-full object-cover" />
      )}
      <CardContent className="flex h-full flex-col gap-2">
        <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
          <span className="truncate font-medium text-foreground/80">{article.source_name}</span>
          <span>·</span>
          <time dateTime={article.published_at ?? article.fetched_at}>{formatRelative(article.published_at ?? article.fetched_at, lang === "ta" ? "ta" : "en")}</time>
        </div>
        <a href={article.url} target="_blank" rel="noopener noreferrer" className="outline-none hover:underline focus-visible:underline" lang={lang}>
          <h3 className={cn("font-medium", compact ? "line-clamp-2 text-sm" : "line-clamp-3 text-[15px] leading-snug")}>{article.title}</h3>
        </a>
        {!compact && article.description && (
          <p className="line-clamp-3 text-sm text-muted-foreground" lang={lang}>
            {article.description}
          </p>
        )}
        {summary && (
          <p className="rounded-lg bg-accent/50 p-2 text-xs leading-relaxed text-accent-foreground" lang={lang}>
            <Sparkles className="mr-1 inline size-3" aria-hidden />
            {summary}
          </p>
        )}
        {showTopics && article.ai_topics.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {article.ai_topics.slice(0, 3).map((topic) => (
              <Badge key={topic} variant="secondary" className="h-5 text-[10px]">
                {TOPIC_LABELS[topic] ?? topic}
              </Badge>
            ))}
          </div>
        )}
        <div className="mt-auto flex items-center gap-1 pt-1">
          <Button variant="ghost" size="xs" asChild>
            <a href={article.url} target="_blank" rel="noopener noreferrer">
              <ExternalLink /> {t(lang, "openOriginal")}
            </a>
          </Button>
          {!summary && (
            <Button variant="ghost" size="xs" onClick={() => void makeSummary()} disabled={summarizing}>
              {summarizing ? <Loader2 className="animate-spin" /> : <Sparkles />} {t(lang, "summarize")}
            </Button>
          )}
          <Button
            variant="ghost"
            size="icon-xs"
            className="ml-auto"
            onClick={() => void toggleSave()}
            disabled={busy}
            aria-label={saved ? "Remove bookmark" : "Bookmark"}
            aria-pressed={saved}
          >
            {saved ? <BookmarkCheck className="text-primary" /> : <Bookmark />}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
