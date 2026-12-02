"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { AlertTriangle, Copy, Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Field, fieldA11y } from "@/components/shared/field";
import { useUserId } from "@/components/providers/auth-provider";
import { CategorySelect, PaymentMethodSelect } from "@/features/finance/components/finance-selects";
import { useCategories } from "@/features/finance/hooks";
import { ReminderOffsets } from "@/features/bills/components/reminder-offsets";
import { refreshBills } from "@/features/bills/hooks";
import type { Confidence } from "@/lib/bills/heuristic-parser";
import { getSupabase } from "@/lib/supabase/client";
import { toErrorMessage } from "@/lib/errors";
import { SUPPORTED_CURRENCIES, formatCurrency, formatDate, toISODate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { extractionJson, findBillDuplicates, saveConfirmedBill, updateBill } from "@/services/bills";
import { BILL_TYPE_LABELS, billFormSchema, type BillExtraction, type BillFormOutput, type BillFormValues, type ExtractionField } from "@/schemas/bill";
import { BILL_TYPES, type BillDuplicateRow, type BillRow, type ExtractionSource } from "@/types/database";

export type ExtractionContext = {
  source: ExtractionSource;
  ocrText: string | null;
  extraction: BillExtraction | null;
  confidence: Partial<Record<ExtractionField, Confidence>>;
  alternatives: Partial<Record<ExtractionField, string | number>>;
  warnings: string[];
};

const FIELD_FOR: Partial<Record<keyof BillFormValues, ExtractionField>> = {
  merchant: "merchant",
  bill_number: "bill_number",
  bill_date: "bill_date",
  due_date: "due_date",
  amount: "total_amount",
  subtotal: "subtotal",
  tax_amount: "tax_amount",
  category_id: "category",
};

export function emptyBillValues(currency: string, defaults?: Partial<BillFormValues>): BillFormValues {
  return {
    title: "",
    merchant: "",
    bill_number: "",
    bill_type: "other",
    amount: "",
    subtotal: "",
    tax_amount: "",
    currency,
    bill_date: "",
    due_date: "",
    category_id: null,
    status: "unpaid",
    paid_on: "",
    description: "",
    record_expense: false,
    payment_method_id: null,
    recurrence: "none",
    reminders_enabled: true,
    reminder_offsets: [0, 1, 3],
    reminder_time: "",
    ...defaults,
  };
}

export function billToValues(bill: BillRow): BillFormValues {
  return {
    title: bill.title,
    merchant: bill.merchant ?? "",
    bill_number: bill.bill_number ?? "",
    bill_type: bill.bill_type,
    amount: bill.amount !== null ? String(bill.amount) : "",
    subtotal: bill.subtotal !== null ? String(bill.subtotal) : "",
    tax_amount: bill.tax_amount !== null ? String(bill.tax_amount) : "",
    currency: bill.currency,
    bill_date: bill.bill_date ?? "",
    due_date: bill.due_date ?? "",
    category_id: bill.category_id,
    status: bill.status === "paid" ? "paid" : "unpaid",
    paid_on: bill.paid_on ?? "",
    description: bill.description ?? "",
    record_expense: false,
    payment_method_id: null,
    recurrence: bill.recurrence,
    reminders_enabled: bill.reminders_enabled,
    reminder_offsets: bill.reminder_offsets,
    reminder_time: bill.reminder_time?.slice(0, 5) ?? "",
  };
}

export function BillForm({
  initial,
  bill,
  file,
  context,
  formId = "bill-form",
  onSaved,
  onBusyChange,
  footer,
}: {
  initial: BillFormValues;
  bill?: BillRow;
  file?: File | null;
  context?: ExtractionContext;
  formId?: string;
  onSaved: (bill: BillRow) => void;
  onBusyChange?: (busy: boolean) => void;
  footer: (state: { submitting: boolean; canSubmit: boolean }) => React.ReactNode;
}) {
  const userId = useUserId();
  const { data: categories } = useCategories("expense");
  const [duplicates, setDuplicates] = useState<BillDuplicateRow[]>([]);
  const [confirmedDuplicate, setConfirmedDuplicate] = useState(false);
  const [reviewed, setReviewed] = useState(false);

  const form = useForm<BillFormValues, unknown, BillFormOutput>({
    resolver: zodResolver(billFormSchema),
    defaultValues: initial,
  });
  const { errors, isSubmitting } = form.formState;
  const [merchant, billNumber, billDate, amount, status, remindersEnabled, dueDate] = useWatch({
    control: form.control,
    name: ["merchant", "bill_number", "bill_date", "amount", "status", "reminders_enabled", "due_date"],
  });

  // Map the extracted category name to one of the user's categories.
  useEffect(() => {
    const name = context?.extraction?.category?.toLowerCase();
    if (!name || !categories?.length || form.getValues("category_id")) return;
    const match =
      categories.find((c) => c.name.toLowerCase() === name) ??
      categories.find((c) => c.name.toLowerCase().includes(name) || name.includes(c.name.toLowerCase()));
    if (match) form.setValue("category_id", match.id);
  }, [categories, context, form]);

  // Soft duplicate check (bill number + merchant, or merchant + date + amount).
  useEffect(() => {
    const timer = setTimeout(async () => {
      try {
        const parsedAmount = typeof amount === "string" ? Number.parseFloat(amount.replace(/[^\d.]/g, "")) : (amount ?? null);
        const found = await findBillDuplicates(getSupabase(), {
          merchant: merchant?.trim() || null,
          billNumber: billNumber?.trim() || null,
          billDate: billDate || null,
          amount: Number.isFinite(parsedAmount) ? (parsedAmount as number) : null,
          excludeId: bill?.id,
        });
        setDuplicates(found);
      } catch {
        setDuplicates([]);
      }
    }, 500);
    return () => clearTimeout(timer);
  }, [merchant, billNumber, billDate, amount, bill?.id]);

  const lowConfidence = useMemo(
    () => Object.entries(context?.confidence ?? {}).filter(([, c]) => c === "low").map(([f]) => f),
    [context],
  );
  const needsReview = Boolean(context && (lowConfidence.length > 0 || context.warnings.length > 0));
  const canSubmit = (!needsReview || reviewed) && (duplicates.length === 0 || confirmedDuplicate);

  useEffect(() => {
    onBusyChange?.(isSubmitting);
  }, [isSubmitting, onBusyChange]);

  const hint = (name: keyof BillFormValues) => {
    const field = FIELD_FOR[name];
    if (!context || !field) return undefined;
    const alt = context.alternatives[field];
    const level = context.confidence[field];
    if (alt !== undefined) {
      return (
        <span className="flex items-center gap-1 text-warning">
          Pattern match found “{String(alt)}”.
          <button
            type="button"
            className="underline underline-offset-2"
            onClick={() => form.setValue(name as "merchant", String(alt), { shouldDirty: true })}
          >
            Use it
          </button>
        </span>
      );
    }
    if (level === "low") return <span className="text-warning">Please check this value.</span>;
    return undefined;
  };
  const flagged = (name: keyof BillFormValues) => {
    const field = FIELD_FOR[name];
    return Boolean(context && field && (context.confidence[field] === "low" || context.alternatives[field] !== undefined));
  };

  const onSubmit = form.handleSubmit(async (values) => {
    if (!userId || !canSubmit) return;
    const supabase = getSupabase();
    const row = {
      title: values.title,
      merchant: values.merchant,
      bill_number: values.bill_number,
      bill_type: values.bill_type,
      amount: values.amount,
      subtotal: values.subtotal,
      tax_amount: values.tax_amount,
      currency: values.currency,
      bill_date: values.bill_date,
      due_date: values.due_date,
      category_id: values.category_id,
      status: values.status,
      paid_on: values.status === "paid" ? values.paid_on : null,
      description: values.description,
      recurrence: values.recurrence,
      reminders_enabled: values.reminders_enabled,
      reminder_offsets: values.reminder_offsets,
      reminder_time: values.reminder_time,
    };
    try {
      let saved: BillRow;
      if (bill) {
        saved = await updateBill(supabase, bill.id, { ...row, needs_review: false });
        toast.success("Bill updated");
      } else {
        saved = await saveConfirmedBill(supabase, {
          userId,
          file,
          bill: {
            ...row,
            ocr_text: context?.ocrText?.slice(0, 20000) ?? null,
            extraction: context ? extractionJson({ result: context.extraction, confidence: context.confidence, warnings: context.warnings }) : null,
            extraction_source: context?.source ?? "manual",
            needs_review: false,
          },
          recordExpense: values.record_expense
            ? { paymentMethodId: values.payment_method_id, spentOn: values.paid_on ?? values.bill_date ?? toISODate() }
            : null,
        });
        toast.success(values.record_expense ? "Bill saved and expense recorded" : "Bill saved");
      }
      await refreshBills();
      onSaved(saved);
    } catch (error) {
      toast.error(toErrorMessage(error));
    }
  });

  return (
    <form id={formId} onSubmit={onSubmit} className="space-y-5" noValidate>
      {context && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <Badge variant="secondary" className="gap-1">
            <Sparkles className="size-3" />
            {context.source === "webllm" ? "Extracted with on-device AI" : context.source === "heuristic" ? "Extracted with pattern matching" : "Manual entry"}
          </Badge>
          {lowConfidence.length > 0 && <span className="text-warning">{lowConfidence.length} field(s) need a look</span>}
        </div>
      )}

      {context?.warnings.length ? (
        <Alert>
          <AlertTriangle />
          <AlertTitle>Review before saving</AlertTitle>
          <AlertDescription>
            <ul className="list-disc pl-4">
              {context.warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      ) : null}

      {duplicates.length > 0 && (
        <Alert variant="destructive">
          <Copy />
          <AlertTitle>This may be a duplicate</AlertTitle>
          <AlertDescription>
            <ul className="space-y-1">
              {duplicates.map((d) => (
                <li key={d.id}>
                  <Link href={`/bills?bill=${d.id}`} className="underline underline-offset-2" target="_blank">
                    {d.title}
                  </Link>{" "}
                  · {d.bill_date ? formatDate(d.bill_date) : "no date"} · {d.amount !== null ? formatCurrency(d.amount, initial.currency) : "—"}{" "}
                  <span className="opacity-80">({d.match_reason})</span>
                </li>
              ))}
            </ul>
            <label className="mt-2 flex items-center gap-2">
              <Checkbox checked={confirmedDuplicate} onCheckedChange={(v) => setConfirmedDuplicate(v === true)} />
              This is a different bill — save it anyway
            </label>
          </AlertDescription>
        </Alert>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="bill-title" label="Name" error={errors.title?.message} required className="sm:col-span-2">
          <Input placeholder="e.g. Electricity — November" {...fieldA11y("bill-title", errors.title?.message)} {...form.register("title")} />
        </Field>
        <Field id="bill-merchant" label="Merchant / biller" error={errors.merchant?.message} hint={hint("merchant")}>
          <Input className={cn(flagged("merchant") && "border-warning")} {...fieldA11y("bill-merchant")} {...form.register("merchant")} />
        </Field>
        <Field id="bill-number" label="Bill / invoice number" hint={hint("bill_number")}>
          <Input className={cn(flagged("bill_number") && "border-warning")} {...fieldA11y("bill-number")} {...form.register("bill_number")} />
        </Field>
        <Field id="bill-type" label="Type">
          <Controller
            control={form.control}
            name="bill_type"
            render={({ field }) => (
              <Select value={field.value} onValueChange={field.onChange}>
                <SelectTrigger id="bill-type" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {BILL_TYPES.map((t) => (
                    <SelectItem key={t} value={t}>
                      {BILL_TYPE_LABELS[t]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
        </Field>
        <Field id="bill-category" label="Expense category" hint={hint("category_id")}>
          <Controller
            control={form.control}
            name="category_id"
            render={({ field }) => <CategorySelect id="bill-category" kind="expense" value={field.value} onChange={field.onChange} />}
          />
        </Field>
      </div>

      <div className="grid gap-4 sm:grid-cols-4">
        <Field id="bill-amount" label="Total" error={errors.amount?.message} hint={hint("amount")} className="sm:col-span-2">
          <Input inputMode="decimal" className={cn("text-base font-semibold tabular", flagged("amount") && "border-warning")} {...fieldA11y("bill-amount", errors.amount?.message)} {...form.register("amount")} />
        </Field>
        <Field id="bill-subtotal" label="Subtotal" error={errors.subtotal?.message} hint={hint("subtotal")}>
          <Input inputMode="decimal" className={cn("tabular", flagged("subtotal") && "border-warning")} {...fieldA11y("bill-subtotal")} {...form.register("subtotal")} />
        </Field>
        <Field id="bill-tax" label="GST / tax" error={errors.tax_amount?.message} hint={hint("tax_amount")}>
          <Input inputMode="decimal" className={cn("tabular", flagged("tax_amount") && "border-warning")} {...fieldA11y("bill-tax")} {...form.register("tax_amount")} />
        </Field>
        <Field id="bill-currency" label="Currency">
          <Controller
            control={form.control}
            name="currency"
            render={({ field }) => (
              <Select value={field.value} onValueChange={field.onChange}>
                <SelectTrigger id="bill-currency" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SUPPORTED_CURRENCIES.map((c) => (
                    <SelectItem key={c.code} value={c.code}>
                      {c.code}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
        </Field>
        <Field id="bill-date" label="Bill date" error={errors.bill_date?.message} hint={hint("bill_date")}>
          <Input type="date" className={cn(flagged("bill_date") && "border-warning")} {...fieldA11y("bill-date")} {...form.register("bill_date")} />
        </Field>
        <Field id="bill-due" label="Due date" error={errors.due_date?.message} hint={hint("due_date")} className="sm:col-span-2">
          <Input type="date" className={cn(flagged("due_date") && "border-warning")} {...fieldA11y("bill-due")} {...form.register("due_date")} />
        </Field>
      </div>

      <div className="space-y-3 rounded-xl border border-border p-4">
        <Controller
          control={form.control}
          name="status"
          render={({ field }) => (
            <ToggleGroup type="single" variant="outline" value={field.value} onValueChange={(v) => v && field.onChange(v)} aria-label="Payment status">
              <ToggleGroupItem value="unpaid">Unpaid</ToggleGroupItem>
              <ToggleGroupItem value="paid">Paid</ToggleGroupItem>
            </ToggleGroup>
          )}
        />
        {status === "paid" && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="bill-paid-on" label="Paid on" error={errors.paid_on?.message} required>
              <Input type="date" {...fieldA11y("bill-paid-on", errors.paid_on?.message)} {...form.register("paid_on")} />
            </Field>
            {!bill && (
              <Field id="bill-method" label="Paid with">
                <Controller
                  control={form.control}
                  name="payment_method_id"
                  render={({ field }) => <PaymentMethodSelect id="bill-method" value={field.value} onChange={field.onChange} />}
                />
              </Field>
            )}
          </div>
        )}
        {!bill && (
          <Controller
            control={form.control}
            name="record_expense"
            render={({ field }) => (
              <label className="flex items-center gap-2 text-sm">
                <Checkbox checked={field.value} onCheckedChange={(v) => field.onChange(v === true)} />
                Also record this as an expense in Finance
              </label>
            )}
          />
        )}
      </div>

      {status === "unpaid" && (
        <div className="space-y-3 rounded-xl border border-border p-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-sm font-medium">Reminders</p>
              <p className="text-xs text-muted-foreground">
                {dueDate ? "Push notifications before the due date." : "Add a due date to schedule reminders."}
              </p>
            </div>
            <Controller
              control={form.control}
              name="reminders_enabled"
              render={({ field }) => <Switch checked={field.value} onCheckedChange={field.onChange} aria-label="Enable reminders" />}
            />
          </div>
          {remindersEnabled && (
            <>
              <Controller
                control={form.control}
                name="reminder_offsets"
                render={({ field }) => <ReminderOffsets value={field.value} onChange={field.onChange} />}
              />
              <div className="grid gap-4 sm:grid-cols-2">
                <Field id="bill-reminder-time" label="Remind at" hint="Leave empty to use your default time.">
                  <Input type="time" {...fieldA11y("bill-reminder-time")} {...form.register("reminder_time")} />
                </Field>
                <Field id="bill-recurrence" label="Repeats">
                  <Controller
                    control={form.control}
                    name="recurrence"
                    render={({ field }) => (
                      <Select value={field.value} onValueChange={field.onChange}>
                        <SelectTrigger id="bill-recurrence" className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">Doesn&apos;t repeat</SelectItem>
                          <SelectItem value="weekly">Weekly</SelectItem>
                          <SelectItem value="monthly">Monthly</SelectItem>
                          <SelectItem value="quarterly">Quarterly</SelectItem>
                          <SelectItem value="yearly">Yearly</SelectItem>
                        </SelectContent>
                      </Select>
                    )}
                  />
                </Field>
              </div>
            </>
          )}
        </div>
      )}

      <Field id="bill-description" label="Notes">
        <Textarea rows={2} {...fieldA11y("bill-description")} {...form.register("description")} />
      </Field>

      {needsReview && (
        <div className="flex items-center gap-2 rounded-lg bg-warning/10 p-3">
          <Checkbox id="bill-reviewed" checked={reviewed} onCheckedChange={(v) => setReviewed(v === true)} />
          <Label htmlFor="bill-reviewed" className="text-sm">
            I&apos;ve checked the extracted details
          </Label>
        </div>
      )}

      {footer({ submitting: isSubmitting, canSubmit })}
    </form>
  );
}

export function SubmitBillButton({ submitting, canSubmit, label = "Save bill" }: { submitting: boolean; canSubmit: boolean; label?: string }) {
  return (
    <Button type="submit" disabled={submitting || !canSubmit}>
      {submitting && <Loader2 className="animate-spin" />} {label}
    </Button>
  );
}
