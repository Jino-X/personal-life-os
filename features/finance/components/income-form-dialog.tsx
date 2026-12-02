"use client";

import { useEffect, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { Field, fieldA11y } from "@/components/shared/field";
import { useUserId } from "@/components/providers/auth-provider";
import { AmountInput } from "@/features/finance/components/amount-input";
import { CategorySelect, PaymentMethodSelect } from "@/features/finance/components/finance-selects";
import { refreshFinance } from "@/features/finance/hooks";
import { useCurrency } from "@/hooks/use-profile";
import { getSupabase } from "@/lib/supabase/client";
import { enqueueInsert, isOfflineError } from "@/lib/offline/outbox";
import { toErrorMessage } from "@/lib/errors";
import { toISODate } from "@/lib/format";
import { createIncome, getIncome, updateIncome } from "@/services/finance";
import { incomeSchema, type IncomeFormValues, type IncomeInput } from "@/schemas/finance";
import type { IncomeDefaults } from "@/stores/quick-actions-store";
import type { IncomeRow } from "@/types/database";

const EMPTY: IncomeFormValues = {
  amount: "",
  received_on: "",
  source: "",
  category_id: null,
  payment_method_id: null,
  description: "",
  notes: "",
  recurrence: "none",
};

export function IncomeFormDialog({
  open,
  onOpenChange,
  editId,
  defaults,
  origin = "manual",
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editId?: string;
  defaults?: IncomeDefaults;
  origin?: "manual" | "voice";
  onSaved?: (row: Pick<IncomeRow, "id" | "amount" | "received_on">) => void;
}) {
  const userId = useUserId();
  const currency = useCurrency();
  const [loadingRow, setLoadingRow] = useState(false);

  const form = useForm<IncomeFormValues, unknown, IncomeInput>({
    resolver: zodResolver(incomeSchema),
    defaultValues: EMPTY,
  });
  const { errors, isSubmitting } = form.formState;

  useEffect(() => {
    if (!open) return;
    if (editId) {
      let cancelled = false;
      queueMicrotask(() => setLoadingRow(true));
      getIncome(getSupabase(), editId)
        .then((row) => {
          if (cancelled) return;
          form.reset({
            amount: String(row.amount),
            received_on: row.received_on,
            source: row.source,
            category_id: row.category_id,
            payment_method_id: row.payment_method_id,
            description: row.description ?? "",
            notes: row.notes ?? "",
            recurrence: row.recurrence,
          });
        })
        .catch((error) => toast.error(toErrorMessage(error)))
        .finally(() => !cancelled && setLoadingRow(false));
      return () => {
        cancelled = true;
      };
    }
    form.reset({
      ...EMPTY,
      received_on: toISODate(),
      ...defaults,
      amount: defaults?.amount !== undefined ? String(defaults.amount) : "",
    });
  }, [open, editId, defaults, form]);

  const onSubmit = form.handleSubmit(async (values) => {
    if (!userId) return;
    const supabase = getSupabase();
    try {
      if (editId) {
        const row = await updateIncome(supabase, editId, values);
        toast.success("Income updated");
        onSaved?.(row);
      } else {
        const payload = { id: crypto.randomUUID(), user_id: userId, currency, origin, ...values };
        try {
          const row = await createIncome(supabase, payload);
          toast.success("Income added");
          onSaved?.(row);
        } catch (error) {
          if (!isOfflineError(error)) throw error;
          await enqueueInsert("income", { ...payload, origin: "offline" });
          toast.info("You're offline — income saved on this device and will sync automatically.");
          onSaved?.(payload);
        }
      }
      void refreshFinance();
      onOpenChange(false);
    } catch (error) {
      toast.error(toErrorMessage(error));
    }
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{editId ? "Edit income" : "Add income"}</DialogTitle>
          <DialogDescription>
            {origin === "voice" ? "Check the details the assistant understood before saving." : "Record money you received."}
          </DialogDescription>
        </DialogHeader>
        {loadingRow ? (
          <div className="space-y-3">
            <Skeleton className="h-12" />
            <Skeleton className="h-24" />
          </div>
        ) : (
          <form id="income-form" onSubmit={onSubmit} className="grid gap-4" noValidate>
            <Field id="income-amount" label="Amount" error={errors.amount?.message} required>
              <AmountInput
                currency={currency}
                autoFocus={!editId}
                {...fieldA11y("income-amount", errors.amount?.message)}
                {...form.register("amount")}
              />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="income-source" label="Source" error={errors.source?.message} required>
                <Input placeholder="e.g. Salary" {...fieldA11y("income-source", errors.source?.message)} {...form.register("source")} />
              </Field>
              <Field id="income-date" label="Received on" error={errors.received_on?.message} required>
                <Input type="date" {...fieldA11y("income-date", errors.received_on?.message)} {...form.register("received_on")} />
              </Field>
              <Field id="income-category" label="Category">
                <Controller
                  control={form.control}
                  name="category_id"
                  render={({ field }) => (
                    <CategorySelect id="income-category" kind="income" value={field.value} onChange={field.onChange} />
                  )}
                />
              </Field>
              <Field id="income-method" label="Received via">
                <Controller
                  control={form.control}
                  name="payment_method_id"
                  render={({ field }) => <PaymentMethodSelect id="income-method" value={field.value} onChange={field.onChange} />}
                />
              </Field>
              <Field id="income-recurrence" label="Repeats">
                <Controller
                  control={form.control}
                  name="recurrence"
                  render={({ field }) => (
                    <Select value={field.value} onValueChange={field.onChange}>
                      <SelectTrigger id="income-recurrence" className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">One-time</SelectItem>
                        <SelectItem value="weekly">Weekly</SelectItem>
                        <SelectItem value="monthly">Monthly</SelectItem>
                        <SelectItem value="yearly">Yearly</SelectItem>
                      </SelectContent>
                    </Select>
                  )}
                />
              </Field>
              <Field id="income-description" label="Description" error={errors.description?.message}>
                <Input {...fieldA11y("income-description", errors.description?.message)} {...form.register("description")} />
              </Field>
            </div>
            <Field id="income-notes" label="Notes" error={errors.notes?.message}>
              <Textarea rows={2} {...fieldA11y("income-notes", errors.notes?.message)} {...form.register("notes")} />
            </Field>
          </form>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" form="income-form" disabled={isSubmitting || loadingRow}>
            {isSubmitting && <Loader2 className="animate-spin" />}
            {editId ? "Save changes" : "Add income"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
