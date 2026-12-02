"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, FileText, FileUp, Keyboard, Loader2, ScanText, Sparkles, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";
import { AiModelStatus } from "@/components/shared/ai-model-status";
import { BillForm, SubmitBillButton, emptyBillValues, type ExtractionContext } from "@/features/bills/components/bill-form";
import { useCurrency } from "@/hooks/use-profile";
import { extractBill, type ExtractionStage } from "@/lib/bills/extract";
import { MB, validateFile } from "@/lib/files";
import { toISODate } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { BillFormValues } from "@/schemas/bill";
import { useAiStore } from "@/stores/ai-store";
import type { BillRow } from "@/types/database";

const ACCEPTED = ["application/pdf", "image/jpeg", "image/png", "image/webp"] as const;
const MAX_BYTES = 10 * MB;

type Step =
  | { name: "select" }
  | { name: "processing"; file: File; stage: ExtractionStage }
  | { name: "review"; file: File | null; initial: BillFormValues; context?: ExtractionContext };

export function BillUploadDialog({
  open,
  onOpenChange,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved?: (bill: BillRow) => void;
}) {
  const currency = useCurrency();
  const [step, setStep] = useState<Step>({ name: "select" });
  const [dragging, setDragging] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);
  const aiEnabled = useAiStore((s) => s.enabled);
  const aiStatus = useAiStore((s) => s.status);
  const modelId = useAiStore((s) => s.modelId);
  const ensureLoaded = useAiStore((s) => s.ensureLoaded);
  const aiProgress = useAiStore((s) => s.progress);
  const aiText = useAiStore((s) => s.progressText);

  const close = useCallback(
    (next: boolean) => {
      if (!next) {
        abortRef.current?.abort();
        setStep({ name: "select" });
      }
      onOpenChange(next);
    },
    [onOpenChange],
  );

  useEffect(() => () => abortRef.current?.abort(), []);

  const process = async (file: File) => {
    const check = await validateFile(file, { allowed: ACCEPTED, maxBytes: MAX_BYTES, sniff: true });
    if (!check.ok) {
      toast.error(check.error);
      return;
    }
    const controller = new AbortController();
    abortRef.current = controller;
    setStep({ name: "processing", file, stage: { step: "ocr", progress: 0, message: "Preparing…" } });
    try {
      const outcome = await extractBill(file, {
        useAi: aiEnabled && aiStatus !== "unsupported",
        modelId,
        ensureModel: ensureLoaded,
        signal: controller.signal,
        onStage: (stage) => setStep((s) => (s.name === "processing" ? { ...s, stage } : s)),
      });
      const x = outcome.extraction;
      const paid = x.payment_status === "paid";
      setStep({
        name: "review",
        file,
        initial: emptyBillValues(x.currency ?? currency, {
          title: x.merchant ? `${x.merchant}${x.bill_date ? ` — ${new Date(`${x.bill_date}T00:00`).toLocaleString("en-IN", { month: "short", year: "numeric" })}` : ""}` : "",
          merchant: x.merchant ?? "",
          bill_number: x.bill_number ?? "",
          bill_type: x.bill_type ?? "other",
          amount: x.total_amount !== null ? String(x.total_amount) : "",
          subtotal: x.subtotal !== null ? String(x.subtotal) : "",
          tax_amount: x.tax_amount !== null ? String(x.tax_amount) : "",
          bill_date: x.bill_date ?? "",
          due_date: x.due_date ?? "",
          status: paid ? "paid" : "unpaid",
          paid_on: paid ? (x.bill_date ?? toISODate()) : "",
          record_expense: paid,
          description: x.description ?? "",
          reminders_enabled: !paid && Boolean(x.due_date),
        }),
        context: {
          source: outcome.source,
          ocrText: outcome.ocr.text,
          extraction: x,
          confidence: outcome.confidence,
          alternatives: outcome.alternatives,
          warnings: outcome.warnings,
        },
      });
    } catch (error) {
      if ((error as Error).name === "AbortError") return;
      toast.error((error as Error).message || "We couldn't read that file.");
      // Manual correction path: keep the file, let the user type the details.
      setStep({ name: "review", file, initial: emptyBillValues(currency), context: undefined });
    } finally {
      abortRef.current = null;
    }
  };

  const onFiles = (files: FileList | null) => {
    const file = files?.[0];
    if (file) void process(file);
  };

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className={cn("max-h-[94dvh] overflow-y-auto", step.name === "review" ? "sm:max-w-5xl" : "sm:max-w-lg")}>
        <DialogHeader>
          <DialogTitle>
            {step.name === "select" ? "Upload a bill" : step.name === "processing" ? "Reading your bill" : "Review & confirm"}
          </DialogTitle>
          <DialogDescription>
            {step.name === "review"
              ? "Nothing is saved until you confirm. Edit anything that looks wrong."
              : "PDF invoices, JPG/PNG photos or a camera capture. Text is extracted on this device."}
          </DialogDescription>
        </DialogHeader>

        {step.name === "select" && (
          <div className="space-y-4">
            <div
              role="button"
              tabIndex={0}
              onClick={() => fileInput.current?.click()}
              onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && fileInput.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                onFiles(e.dataTransfer.files);
              }}
              className={cn(
                "flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-6 py-10 text-center transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                dragging ? "border-primary bg-accent/50" : "border-border hover:bg-muted/50",
              )}
            >
              <FileUp className="size-8 text-muted-foreground" aria-hidden />
              <p className="text-sm font-medium">Drop a file or click to browse</p>
              <p className="text-xs text-muted-foreground">PDF, JPG, JPEG, PNG · up to 10 MB</p>
            </div>
            <input
              ref={fileInput}
              type="file"
              accept="application/pdf,image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(e) => {
                onFiles(e.target.files);
                e.target.value = "";
              }}
            />
            <input
              ref={cameraInput}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => {
                onFiles(e.target.files);
                e.target.value = "";
              }}
            />
            <div className="grid grid-cols-2 gap-2">
              <Button variant="outline" onClick={() => cameraInput.current?.click()}>
                <Camera /> Take a photo
              </Button>
              <Button variant="outline" onClick={() => setStep({ name: "review", file: null, initial: emptyBillValues(currency) })}>
                <Keyboard /> Enter manually
              </Button>
            </div>
            <AiModelStatus />
          </div>
        )}

        {step.name === "processing" && (
          <div className="space-y-5 py-2" role="status" aria-live="polite">
            <div className="flex items-center gap-3 rounded-lg border border-border p-3">
              <FileText className="size-5 text-muted-foreground" aria-hidden />
              <span className="min-w-0 flex-1 truncate text-sm">{step.file.name}</span>
            </div>
            <StageRow
              icon={ScanText}
              label="Reading text (OCR)"
              active={step.stage.step === "ocr"}
              done={step.stage.step !== "ocr"}
              progress={step.stage.step === "ocr" ? step.stage.progress : 1}
              message={step.stage.step === "ocr" ? step.stage.message : "Done"}
            />
            {aiEnabled && aiStatus !== "unsupported" && (
              <StageRow
                icon={Sparkles}
                label="Understanding the bill (on-device AI)"
                active={step.stage.step === "ai"}
                done={step.stage.step === "done"}
                progress={aiStatus === "loading" ? aiProgress : step.stage.step === "ai" ? step.stage.progress : step.stage.step === "done" ? 1 : 0}
                message={aiStatus === "loading" ? `Loading model · ${Math.round(aiProgress * 100)}% · ${aiText}` : step.stage.step === "ai" ? step.stage.message : "Waiting…"}
              />
            )}
            <DialogFooter>
              <Button
                variant="outline"
                onClick={() => {
                  abortRef.current?.abort();
                  setStep({ name: "select" });
                }}
              >
                <X /> Cancel
              </Button>
            </DialogFooter>
          </div>
        )}

        {step.name === "review" && (
          <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
            <FilePreview file={step.file} ocrText={step.context?.ocrText ?? null} />
            <BillForm
              initial={step.initial}
              file={step.file}
              context={step.context}
              onSaved={(bill) => {
                onSaved?.(bill);
                close(false);
              }}
              footer={({ submitting, canSubmit }) => (
                <DialogFooter className="sticky bottom-0 bg-popover pt-2">
                  <Button type="button" variant="outline" onClick={() => setStep({ name: "select" })} disabled={submitting}>
                    Start over
                  </Button>
                  <SubmitBillButton submitting={submitting} canSubmit={canSubmit} />
                </DialogFooter>
              )}
            />
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function StageRow({
  icon: Icon,
  label,
  active,
  done,
  progress,
  message,
}: {
  icon: typeof ScanText;
  label: string;
  active: boolean;
  done: boolean;
  progress: number;
  message: string;
}) {
  return (
    <div className={cn("space-y-2", !active && !done && "opacity-50")}>
      <div className="flex items-center gap-2 text-sm">
        {active ? <Loader2 className="size-4 animate-spin text-primary" /> : <Icon className={cn("size-4", done ? "text-positive" : "text-muted-foreground")} />}
        <span className="font-medium">{label}</span>
      </div>
      <Progress value={Math.round(progress * 100)} className="h-1.5" aria-label={label} />
      <p className="truncate text-xs text-muted-foreground">{message}</p>
    </div>
  );
}

function FilePreview({ file, ocrText }: { file: File | null; ocrText: string | null }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!file) return;
    const objectUrl = URL.createObjectURL(file);
    queueMicrotask(() => setUrl(objectUrl));
    return () => URL.revokeObjectURL(objectUrl);
  }, [file]);

  if (!file) {
    return (
      <div className="hidden items-center justify-center rounded-xl border border-dashed text-sm text-muted-foreground lg:flex">
        Manual entry — no attachment
      </div>
    );
  }
  return (
    <div className="space-y-3">
      <div className="overflow-hidden rounded-xl border border-border bg-muted/40">
        {url && file.type === "application/pdf" ? (
          <iframe src={url} title="Bill preview" className="h-80 w-full lg:h-[28rem]" />
        ) : url ? (
          // eslint-disable-next-line @next/next/no-img-element -- local object URL preview
          <img src={url} alt="Bill preview" className="max-h-[28rem] w-full object-contain" />
        ) : null}
      </div>
      {ocrText && (
        <details className="rounded-lg border border-border p-3 text-xs">
          <summary className="cursor-pointer font-medium">Extracted text</summary>
          <pre className="mt-2 max-h-48 overflow-auto font-mono text-[11px] whitespace-pre-wrap text-muted-foreground">{ocrText}</pre>
        </details>
      )}
    </div>
  );
}
