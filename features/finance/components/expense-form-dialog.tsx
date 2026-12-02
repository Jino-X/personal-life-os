"use client";

import { useEffect, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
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
import { createExpense, getExpense, updateExpense } from "@/services/finance";
import { expenseSchema, type ExpenseFormValues, type ExpenseInput } from "@/schemas/finance";
import type { ExpenseDefaults } from "@/stores/quick-actions-store";
import type { TransactionRow } from "@/types/database";

const EMPTY: ExpenseFormValues = {
  amount: "",
  spent_on: "",
  category_id: null,
  payment_method_id: null,
  merchant: "",
  description: "",
  notes: "",
  tags: "",
};

export function ExpenseFormDialog({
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
  defaults?: ExpenseDefaults;
  origin?: "manual" | "voice" | "bill";
  onSaved?: (row: Pick<TransactionRow, "id" | "amount" | "spent_on">) => void;
}) {
  const userId = useUserId();
  const currency = useCurrency();
  const [loadingRow, setLoadingRow] = useState(false);

  const form = useForm<ExpenseFormValues, unknown, ExpenseInput>({
    resolver: zodResolver(expenseSchema),
    defaultValues: EMPTY,
  });
  const { errors, isSubmitting } = form.formState;

  useEffect(() => {
    if (!open) return;
    if (editId) {
      let cancelled = false;
      queueMicrotask(() => setLoadingRow(true));
      getExpense(getSupabase(), editId)
        .then((row) => {
          if (cancelled) return;
          form.reset({
            amount: String(row.amount),
            spent_on: row.spent_on,
            category_id: row.category_id,
            payment_method_id: row.payment_method_id,
            merchant: row.merchant ?? "",
            description: row.description ?? "",
            notes: row.notes ?? "",
            tags: row.tags.join(", "),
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
      spent_on: toISODate(),
      ...defaults,
      amount: defaults?.amount !== undefined ? String(defaults.amount) : "",
    });
  }, [open, editId, defaults, form]);

  const onSubmit = form.handleSubmit(async (values) => {
    if (!userId) return;
    const supabase = getSupabase();
    try {
      if (editId) {
        const row = await updateExpense(supabase, editId, values);
        toast.success("Expense updated");
        onSaved?.(row);
      } else {
        const payload = { id: crypto.randomUUID(), user_id: userId, currency, origin, ...values };
        try {
          const row = await createExpense(supabase, payload);
          toast.success("Expense added");
          onSaved?.(row);
        } catch (error) {
          if (!isOfflineError(error)) throw error;
          await enqueueInsert("transactions", { ...payload, origin: "offline" });
          toast.info("You're offline — expense saved on this device and will sync automatically.");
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
          <DialogTitle>{editId ? "Edit expense" : "Add expense"}</DialogTitle>
          <DialogDescription>
            {origin === "voice" ? "Check the details the assistant understood before saving." : "Record money you spent."}
          </DialogDescription>
        </DialogHeader>
        {loadingRow ? (
          <div className="space-y-3">
            <Skeleton className="h-12" />
            <Skeleton className="h-24" />
          </div>
        ) : (
          <form id="expense-form" onSubmit={onSubmit} className="grid gap-4" noValidate>
            <Field id="expense-amount" label="Amount" error={errors.amount?.message} required>
              <AmountInput
                currency={currency}
                autoFocus={!editId}
                {...fieldA11y("expense-amount", errors.amount?.message)}
                {...form.register("amount")}
              />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="expense-date" label="Date" error={errors.spent_on?.message} required>
                <Input type="date" max="2100-12-31" {...fieldA11y("expense-date", errors.spent_on?.message)} {...form.register("spent_on")} />
              </Field>
              <Field id="expense-category" label="Category">
                <Controller
                  control={form.control}
                  name="category_id"
                  render={({ field }) => (
                    <CategorySelect id="expense-category" kind="expense" value={field.value} onChange={field.onChange} />
                  )}
                />
              </Field>
              <Field id="expense-merchant" label="Merchant / payee" error={errors.merchant?.message}>
                <Input placeholder="e.g. Big Bazaar" {...fieldA11y("expense-merchant", errors.merchant?.message)} {...form.register("merchant")} />
              </Field>
              <Field id="expense-method" label="Paid with">
                <Controller
                  control={form.control}
                  name="payment_method_id"
                  render={({ field }) => <PaymentMethodSelect id="expense-method" value={field.value} onChange={field.onChange} />}
                />
              </Field>
            </div>
            <Field id="expense-description" label="Description" error={errors.description?.message}>
              <Input placeholder="What was it for?" {...fieldA11y("expense-description", errors.description?.message)} {...form.register("description")} />
            </Field>
            <Field id="expense-tags" label="Tags" hint="Comma separated, e.g. family, monthly">
              <Input {...fieldA11y("expense-tags")} {...form.register("tags")} />
            </Field>
            <Field id="expense-notes" label="Notes" error={errors.notes?.message}>
              <Textarea rows={2} {...fieldA11y("expense-notes", errors.notes?.message)} {...form.register("notes")} />
            </Field>
          </form>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" form="expense-form" disabled={isSubmitting || loadingRow}>
            {isSubmitting && <Loader2 className="animate-spin" />}
            {editId ? "Save changes" : "Add expense"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
