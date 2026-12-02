"use client";

import { useCallback, useEffect, useState } from "react";
import { CloudOff, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { mutate } from "swr";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useOnline } from "@/hooks/use-online";
import { flushOutbox, pendingOutboxCount } from "@/lib/offline/outbox";

/**
 * Shows connectivity + queued offline changes, and flushes the outbox when
 * the browser comes back online or the service worker fires a sync event.
 */
export function SyncStatus() {
  const online = useOnline();
  const [pending, setPending] = useState(0);
  const [syncing, setSyncing] = useState(false);

  const refreshCount = useCallback(() => {
    void pendingOutboxCount().then(setPending);
  }, []);

  const flush = useCallback(async () => {
    if (!navigator.onLine) return;
    setSyncing(true);
    try {
      const synced = await flushOutbox();
      if (synced > 0) {
        toast.success(`Synced ${synced} offline change${synced === 1 ? "" : "s"}`);
        await mutate(() => true);
      }
    } finally {
      setSyncing(false);
      refreshCount();
    }
  }, [refreshCount]);

  useEffect(() => {
    refreshCount();
    const onFlush = () => void flush();
    window.addEventListener("plos:outbox-changed", refreshCount);
    window.addEventListener("plos:flush-outbox", onFlush);
    window.addEventListener("online", onFlush);
    const initial = window.setTimeout(onFlush, 800);
    return () => {
      window.clearTimeout(initial);
      window.removeEventListener("plos:outbox-changed", refreshCount);
      window.removeEventListener("plos:flush-outbox", onFlush);
      window.removeEventListener("online", onFlush);
    };
  }, [flush, refreshCount]);

  if (online && pending === 0) return null;

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        {online ? (
          <Button variant="ghost" size="sm" onClick={() => void flush()} disabled={syncing}>
            <RefreshCw className={syncing ? "animate-spin" : undefined} />
            <span className="tabular">{pending}</span>
          </Button>
        ) : (
          <Badge variant="outline" className="gap-1.5 border-warning/40 text-warning">
            <CloudOff className="size-3.5" /> Offline{pending ? ` · ${pending}` : ""}
          </Badge>
        )}
      </TooltipTrigger>
      <TooltipContent>
        {online
          ? `${pending} change${pending === 1 ? "" : "s"} waiting to sync — click to sync now`
          : "You're offline. New expenses and income are saved on this device and synced later."}
      </TooltipContent>
    </Tooltip>
  );
}
