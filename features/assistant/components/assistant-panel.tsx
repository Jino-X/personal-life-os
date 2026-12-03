"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { mutate } from "swr";
import {
  ArrowRight,
  Bot,
  Check,
  Cpu,
  Loader2,
  Mic,
  MicOff,
  Pencil,
  Radio,
  Send,
  Square,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { SavingsTrendChart } from "@/components/charts/finance-charts";
import { AiModelStatus } from "@/components/shared/ai-model-status";
import { useUserId } from "@/components/providers/auth-provider";
import { execute, plan, understand, type AssistantCard } from "@/features/assistant/engine";
import { keyMatches } from "@/hooks/use-data";
import { useCurrency } from "@/hooks/use-profile";
import { useSpeechRecognition } from "@/hooks/use-speech-recognition";
import { isRealtimeAvailable, startRealtime, type RealtimeSession } from "@/lib/assistant/livekit";
import { toErrorMessage } from "@/lib/errors";
import { formatCurrency } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useAiStore } from "@/stores/ai-store";
import { useAssistantStore, type AssistantMessage } from "@/stores/assistant-store";
import { useQuickActions } from "@/stores/quick-actions-store";

const SUGGESTIONS = [
  "I spent 450 rupees on groceries today",
  "Add 5000 rupees as income",
  "Remind me to pay my electricity bill on December 10",
  "How much did I spend this month?",
  "Show my savings for the last three months",
  "How much do I owe?",
  "Save this link in my study materials",
  "Create a private note",
  "Show today's AI news",
];

export function AssistantPanel({ variant, autoListen = false }: { variant: "sheet" | "page"; autoListen?: boolean }) {
  const router = useRouter();
  const userId = useUserId();
  const currency = useCurrency();
  const openQuick = useQuickActions((s) => s.open);
  const { messages, busy, voiceLang, add, updateCard, setBusy, clear, setVoiceLang, setOpen } = useAssistantStore();
  const ai = useAiStore();
  const [input, setInput] = useState("");
  const abortRef = useRef<AbortController | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [realtime, setRealtime] = useState<RealtimeSession | null>(null);
  const [realtimeInterim, setRealtimeInterim] = useState("");
  const [connecting, setConnecting] = useState(false);

  const submit = useCallback(
    async (raw: string, source: "voice" | "text" | "realtime") => {
      const text = raw.trim();
      if (!text || busy) return;
      add({ role: "user", text, source });
      setInput("");
      setBusy(true);
      const controller = new AbortController();
      abortRef.current = controller;
      try {
        const { call, engine } = await understand(text, {
          useAi: ai.enabled && ai.status !== "unsupported",
          modelId: ai.modelId,
          ensureModel: ai.ensureLoaded,
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        if (!call) {
          add({
            role: "assistant",
            engine,
            card: {
              type: "error",
              text: "I didn't catch an action in that. Try one of the examples — like “I spent 200 on lunch” or “What bills are due?”.",
            },
          });
          return;
        }
        const card = await plan(call, currency);
        if (controller.signal.aborted) return;
        add({ role: "assistant", engine, card });
        if (card.type === "navigate") {
          router.push(card.href);
          if (variant === "sheet") setOpen(false);
        }
      } catch (error) {
        if ((error as Error).name !== "AbortError") add({ role: "assistant", card: { type: "error", text: toErrorMessage(error) } });
      } finally {
        setBusy(false);
        abortRef.current = null;
      }
    },
    [add, ai, busy, currency, router, setBusy, setOpen, variant],
  );

  const speech = useSpeechRecognition({ lang: voiceLang, onFinal: (text) => void submit(text, "voice") });

  useEffect(() => {
    if (autoListen && speech.supported) {
      const t = setTimeout(() => speech.start(), 300);
      return () => clearTimeout(t);
    }
    // Only on first mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [messages.length, busy, speech.interim]);

  useEffect(() => () => void realtime?.disconnect(), [realtime]);

  const confirm = async (message: AssistantMessage) => {
    if (message.card?.type !== "confirm" || !userId) return;
    updateCard(message.id, { state: "saving" });
    try {
      const outcome = await execute(message.card.call, { userId, currency });
      if (outcome.kind === "done") {
        updateCard(message.id, { state: "done", resultText: outcome.text });
        for (const segment of outcome.refresh) void mutate(keyMatches(segment));
        toast.success(outcome.text);
      } else if (outcome.kind === "open-dialog") {
        updateCard(message.id, { state: "done", resultText: "Opened the form — paste the link there." });
        openQuick({ type: "study-material", defaults: outcome.defaults });
      } else {
        updateCard(message.id, { state: "done", resultText: outcome.text });
        router.push(outcome.href);
        if (variant === "sheet") setOpen(false);
      }
    } catch (error) {
      updateCard(message.id, { state: "failed", resultText: toErrorMessage(error) });
    }
  };

  const edit = (message: AssistantMessage) => {
    if (message.card?.type !== "confirm") return;
    const { call } = message.card;
    if (call.tool === "add_expense") {
      openQuick({
        type: "expense",
        origin: "voice",
        defaults: { amount: call.args.amount, spent_on: call.args.date ?? undefined, merchant: call.args.merchant ?? undefined, description: call.args.description ?? undefined },
      });
    } else if (call.tool === "add_income") {
      openQuick({ type: "income", origin: "voice", defaults: { amount: call.args.amount, received_on: call.args.date ?? undefined, source: call.args.source ?? undefined } });
    } else if (call.tool === "create_reminder") {
      openQuick({ type: "reminder", defaults: { title: call.args.title, due_date: call.args.due_date ?? undefined, bill_type: call.args.bill_type ?? "custom", amount: call.args.amount ?? undefined } });
    } else if (call.tool === "save_study_link") {
      openQuick({ type: "study-material", defaults: { url: call.args.url ?? undefined, title: call.args.title ?? undefined } });
    } else if (call.tool === "create_private_note") {
      openQuick({ type: "secure-note", defaults: { title: call.args.title ?? undefined } });
    }
    updateCard(message.id, { state: "done", resultText: "Opened in the form for editing." });
  };

  const toggleRealtime = async () => {
    if (realtime) {
      await realtime.disconnect();
      setRealtime(null);
      setRealtimeInterim("");
      return;
    }
    setConnecting(true);
    try {
      const session = await startRealtime({
        onUserTranscript: (text, final) => {
          if (final) {
            setRealtimeInterim("");
            void submit(text, "realtime");
          } else setRealtimeInterim(text);
        },
        onDisconnected: () => setRealtime(null),
      });
      setRealtime(session);
      toast.success("Realtime voice connected");
    } catch (error) {
      toast.error(toErrorMessage(error));
    } finally {
      setConnecting(false);
    }
  };

  const listening = speech.listening;

  return (
    <div className={cn("flex min-h-0 flex-col", variant === "page" ? "h-[calc(100dvh-11rem)] lg:h-[calc(100dvh-9rem)]" : "h-full")}>
      <div className="flex items-center gap-2 border-b border-border px-1 pb-3">
        <AiModelStatus compact className="flex-1" />
        <Button variant="ghost" size="icon-sm" aria-label="Clear conversation" onClick={clear} disabled={!messages.length}>
          <Trash2 />
        </Button>
      </div>

      <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto px-1 py-4" aria-live="polite">
        {messages.length === 0 && (
          <div className="space-y-4 py-4 text-center">
            <div className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-accent text-accent-foreground">
              <Bot className="size-6" aria-hidden />
            </div>
            <div className="space-y-1">
              <p className="font-medium">Ask or tell me anything about your money, bills and day</p>
              <p className="text-xs text-muted-foreground">
                Voice or text. Understood on this device; nothing is saved until you confirm.
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-2">
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => void submit(s, "text")}
                  className="rounded-full border border-border px-3 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((m) =>
          m.role === "user" ? (
            <div key={m.id} className="flex justify-end">
              <div className="max-w-[85%] rounded-2xl rounded-br-md bg-primary px-3.5 py-2 text-sm text-primary-foreground">
                {m.source !== "text" && <Mic className="mr-1 inline size-3 opacity-70" aria-label="Spoken" />}
                {m.text}
              </div>
            </div>
          ) : (
            <div key={m.id} className="flex gap-2">
              <span className="mt-1 flex size-7 shrink-0 items-center justify-center rounded-lg bg-muted">
                <Bot className="size-4" aria-hidden />
              </span>
              <div className="min-w-0 flex-1">
                {m.card && <CardView message={m} card={m.card} currency={currency} onConfirm={() => void confirm(m)} onEdit={() => edit(m)} onCancel={() => updateCard(m.id, { state: "cancelled" })} />}
                {m.engine && m.engine !== "none" && (
                  <p className="mt-1 flex items-center gap-1 text-[10px] text-muted-foreground">
                    <Cpu className="size-3" /> {m.engine === "webllm" ? "Understood by on-device AI" : "Understood by pattern matching"}
                  </p>
                )}
              </div>
            </div>
          ),
        )}

        {busy && (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            {ai.status === "loading" ? `Loading on-device model… ${Math.round(ai.progress * 100)}%` : "Thinking…"}
            <Button variant="ghost" size="xs" onClick={() => abortRef.current?.abort()}>
              <X /> Cancel
            </Button>
          </div>
        )}
      </div>

      {(listening || realtimeInterim) && (
        <div className="mb-2 flex items-center gap-3 rounded-xl border border-primary/30 bg-accent/50 p-3" role="status">
          <span className="relative flex size-3">
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-primary opacity-60" />
            <span className="relative inline-flex size-3 rounded-full bg-primary" />
          </span>
          <p className="min-w-0 flex-1 text-sm">{speech.interim || realtimeInterim || "Listening…"}</p>
          {listening && (
            <>
              <Button size="sm" variant="outline" onClick={speech.cancel}>
                <X /> Cancel
              </Button>
              <Button size="sm" onClick={speech.stop}>
                <Square /> Stop
              </Button>
            </>
          )}
        </div>
      )}
      {speech.error && (
        <p role="alert" className="mb-2 flex items-center gap-2 text-xs text-destructive">
          <MicOff className="size-3.5" /> {speech.error}
        </p>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit(input, "text");
        }}
        className="flex items-end gap-2 border-t border-border pt-3"
      >
        <Textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void submit(input, "text");
            }
          }}
          rows={1}
          placeholder={listening ? "Listening…" : "Type a request, e.g. “spent 300 on lunch”"}
          className="max-h-32 min-h-10 resize-none"
          aria-label="Message the assistant"
        />
        <Button
          type="button"
          size="icon-lg"
          variant={listening ? "destructive" : "outline"}
          onClick={listening ? speech.stop : speech.start}
          disabled={!speech.supported || busy}
          aria-label={listening ? "Stop listening" : "Speak"}
          title={speech.supported ? undefined : "Voice input isn't supported in this browser"}
        >
          {listening ? <Square /> : <Mic />}
        </Button>
        <Button type="submit" size="icon-lg" disabled={!input.trim() || busy} aria-label="Send">
          <Send />
        </Button>
      </form>
      <div className="flex flex-wrap items-center gap-2 pt-2 text-[11px] text-muted-foreground">
        <span>
          Mic:{" "}
          {!speech.supported ? "not supported here" : speech.permission === "granted" ? "allowed" : speech.permission === "denied" ? "blocked" : "will ask"}
        </span>
        <Select value={voiceLang} onValueChange={(v) => setVoiceLang(v as typeof voiceLang)}>
          <SelectTrigger size="sm" className="h-6 w-auto gap-1 border-none px-1 text-[11px]" aria-label="Voice language">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="en-IN">English (India)</SelectItem>
            <SelectItem value="en-US">English (US)</SelectItem>
            <SelectItem value="ta-IN">தமிழ்</SelectItem>
          </SelectContent>
        </Select>
        {isRealtimeAvailable() && (
          <Button variant="ghost" size="xs" onClick={() => void toggleRealtime()} disabled={connecting}>
            {connecting ? <Loader2 className="animate-spin" /> : <Radio className={cn(realtime && "text-positive")} />}
            {realtime ? "Realtime on" : "Realtime voice"}
          </Button>
        )}
      </div>
    </div>
  );
}

function CardView({
  message,
  card,
  currency,
  onConfirm,
  onEdit,
  onCancel,
}: {
  message: AssistantMessage;
  card: AssistantCard;
  currency: string;
  onConfirm: () => void;
  onEdit: () => void;
  onCancel: () => void;
}) {
  if (card.type === "error") return <p className="rounded-2xl rounded-tl-md bg-muted px-3.5 py-2 text-sm">{card.text}</p>;
  if (card.type === "navigate") {
    return (
      <p className="flex items-center gap-1.5 rounded-2xl rounded-tl-md bg-muted px-3.5 py-2 text-sm">
        <ArrowRight className="size-4" /> {card.label}
      </p>
    );
  }
  if (card.type === "answer") {
    return (
      <div className="space-y-2 rounded-2xl rounded-tl-md bg-muted px-3.5 py-3 text-sm">
        <p>{card.text}</p>
        {card.chart?.kind === "savings" && (
          <div className="h-40">
            <SavingsTrendChart data={card.chart.data} currency={currency} />
          </div>
        )}
        {card.chart?.kind === "spending" && (
          <ul className="space-y-1.5">
            {card.chart.data.slice(0, 5).map((row) => {
              const max = card.chart?.kind === "spending" ? card.chart.data[0].total : 1;
              return (
                <li key={row.name} className="space-y-0.5">
                  <div className="flex justify-between text-xs">
                    <span>{row.name}</span>
                    <span className="tabular">{formatCurrency(row.total, currency)}</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-background">
                    <div className="h-full rounded-full" style={{ width: `${(row.total / max) * 100}%`, backgroundColor: row.color }} />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {card.links?.map((l) => (
          <Link key={l.href} href={l.href} className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">
            {l.label} <ArrowRight className="size-3" />
          </Link>
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-3 rounded-2xl rounded-tl-md border border-border bg-card p-3.5 text-sm" aria-label={`${card.title} — confirmation`}>
      <div className="flex items-center justify-between gap-2">
        <p className="font-medium">{card.title}</p>
        {card.state === "pending" && <Badge variant="outline">Needs confirmation</Badge>}
        {card.state === "done" && <Badge className="bg-positive/15 text-positive">Done</Badge>}
        {card.state === "cancelled" && <Badge variant="secondary">Cancelled</Badge>}
        {card.state === "failed" && <Badge variant="destructive">Failed</Badge>}
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
        {card.fields.map((f) => (
          <div key={f.label} className="contents">
            <dt className="text-muted-foreground">{f.label}</dt>
            <dd className="font-medium break-words">{f.value}</dd>
          </div>
        ))}
      </dl>
      {card.resultText && <p className={cn("text-xs", card.state === "failed" ? "text-destructive" : "text-muted-foreground")}>{card.resultText}</p>}
      {(card.state === "pending" || card.state === "saving" || card.state === "failed") && (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={onConfirm} disabled={card.state === "saving"} data-message={message.id}>
            {card.state === "saving" ? <Loader2 className="animate-spin" /> : <Check />} Confirm
          </Button>
          <Button size="sm" variant="outline" onClick={onEdit} disabled={card.state === "saving"}>
            <Pencil /> Edit
          </Button>
          <Button size="sm" variant="ghost" onClick={onCancel} disabled={card.state === "saving"}>
            Cancel
          </Button>
        </div>
      )}
    </div>
  );
}
