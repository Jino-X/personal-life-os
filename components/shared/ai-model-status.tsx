"use client";

import { useEffect } from "react";
import { Cpu, Loader2, TriangleAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Switch } from "@/components/ui/switch";
import { AI_MODELS } from "@/lib/ai/webllm";
import { cn } from "@/lib/utils";
import { useAiStore } from "@/stores/ai-store";

/**
 * On-device AI status: WebGPU support, opt-in toggle (the model is a large
 * one-time download) and a loading indicator with progress.
 */
export function AiModelStatus({ compact = false, className }: { compact?: boolean; className?: string }) {
  const { enabled, status, progress, progressText, error, unsupportedReason, modelId, setEnabled, detect, ensureLoaded } =
    useAiStore();
  const model = AI_MODELS.find((m) => m.id === modelId);

  useEffect(() => {
    void detect();
  }, [detect]);

  if (status === "unsupported") {
    return (
      <div className={cn("flex items-start gap-2 rounded-lg border border-border bg-muted/40 p-3 text-xs", className)}>
        <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
        <p className="text-muted-foreground">
          <span className="font-medium text-foreground">On-device AI unavailable.</span> {unsupportedReason} Pattern matching
          and manual entry still work.
        </p>
      </div>
    );
  }

  return (
    <div className={cn("space-y-2 rounded-lg border border-border bg-muted/40 p-3", className)}>
      <div className="flex items-center gap-2">
        <Cpu className="size-4 shrink-0 text-primary" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium">On-device AI</p>
          {!compact && (
            <p className="truncate text-[11px] text-muted-foreground">
              {model?.label} · {model?.note}. Runs privately in your browser.
            </p>
          )}
        </div>
        {status === "ready" && <Badge className="bg-positive/15 text-positive">Ready</Badge>}
        {status === "loading" && <Loader2 className="size-4 animate-spin text-muted-foreground" aria-label="Loading model" />}
        <Switch checked={enabled} onCheckedChange={setEnabled} aria-label="Use on-device AI" />
      </div>
      {enabled && status === "loading" && (
        <div className="space-y-1" role="status" aria-live="polite">
          <Progress value={Math.round(progress * 100)} className="h-1.5" aria-label="Model download progress" />
          <p className="truncate text-[11px] text-muted-foreground">
            {Math.round(progress * 100)}% · {progressText}
          </p>
        </div>
      )}
      {enabled && status === "error" && (
        <div className="flex items-center justify-between gap-2 text-[11px] text-destructive">
          <span className="truncate">{error}</span>
          <Button size="xs" variant="outline" onClick={() => void ensureLoaded()}>
            Retry
          </Button>
        </div>
      )}
      {enabled && status === "idle" && !compact && (
        <Button size="xs" variant="outline" onClick={() => void ensureLoaded()}>
          Download &amp; load model now
        </Button>
      )}
    </div>
  );
}
