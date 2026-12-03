"use client";

import { useEffect } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2, Receipt, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Field, fieldA11y } from "@/components/shared/field";
import { ListSkeleton } from "@/components/shared/loading";
import { useUserId } from "@/components/providers/auth-provider";
import { ReminderOffsets } from "@/features/bills/components/reminder-offsets";
import { refreshDebts, useDebtEntries } from "@/features/debts/hooks";
import { principalRepaid } from "@/features/debts/lib/summary";
import { AmountInput } from "@/features/finance/components/amount-input";
import { PaymentMethodSelect } from "@/features/finance/components/finance-selects";
import { refreshFinance } from "@/features/finance/hooks";
import { getSupabase } from "@/lib/supabase/client";
import { toErrorMessage } from "@/lib/errors";
import { formatCurrency, formatDate, toISODate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { addDebtEntry, createDebt, deleteDebtEntry, updateDebt } from "@/services/debts";
import {
  DEBT_TYPE_LABELS,
  DIRECTION_TEXT,
  debtEntrySchema,
  debtSchema,
  type DebtEntryFormValues,
  type DebtEntryInput,
  type DebtFormValues,
  type DebtInput,
} from "@/schemas/debt";
import { DEBT_TYPES, type DebtDirection, type DebtEntryRow, type DebtEntryType, type DebtRow } from "@/types/database";

function emptyDebt(direction: DebtDirection): DebtFormValues {
  return {
    direction,
    counterparty: "",
    debt_type: "personal",
    principal: "",
    started_on: toISODate(),
    due_date: "",
    interest_rate: "",
    interest_period: "month",
    installment_amount: "",
    reminders_enabled: true,
    reminder_offsets: [0, 3],
    notes: "",
  };
}

export function DebtFormDialog({
  open,
  debt,
  direction,
  currency,
  onOpenChange,
}: {
  open: boolean;
  debt: DebtRow | null;
  /** Direction for a new record. */
  direction: DebtDirection;
  currency: string;
  onOpenChange: (open: boolean) => void;
}) {
  const userId = useUserId();
  const form = useForm<DebtFormValues, unknown, DebtInput>({
    resolver: zodResolver(debtSchema),
    defaultValues: emptyDebt(direction),
  });
  const { errors, isSubmitting } = form.formState;
  const [dir, dueDate, remindersOn] = useWatch({ control: form.control, name: ["direction", "due_date", "reminders_enabled"] });
  const text = DIRECTION_TEXT[dir];

  useEffect(() => {
    if (!open) return;
    form.reset(
      debt
        ? {
            direction: debt.direction,
            counterparty: debt.counterparty,
            debt_type: debt.debt_type,
            principal: String(debt.principal),
            started_on: debt.started_on,
            due_date: debt.due_date ?? "",
            interest_rate: debt.interest_rate === null ? "" : String(debt.interest_rate),
            interest_period: debt.interest_period,
            installment_amount: debt.installment_amount === null ? "" : String(debt.installment_amount),
            reminders_enabled: debt.reminders_enabled,
            reminder_offsets: debt.reminder_offsets,
            notes: debt.notes ?? "",
          }
        : emptyDebt(direction),
    );
  }, [open, debt, direction, form]);

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      if (debt) await updateDebt(getSupabase(), debt.id, values);
      else await createDebt(getSupabase(), { ...values, user_id: userId!, currency });
      await refreshDebts();
      toast.success(debt ? "Record updated" : values.direction === "borrowed" ? "Borrowed money added" : "Lent money added");
      onOpenChange(false);
    } catch (error) {
      toast.error(toErrorMessage(error));
    }
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{debt ? `Edit ${debt.counterparty}` : dir === "borrowed" ? "Money you borrowed" : "Money you lent"}</DialogTitle>
          <DialogDescription>
            {dir === "borrowed"
              ? "From a friend, family member, bank or lender. Record repayments as you make them."
              : "To a friend or family member. Record payments as you get them back."}
          </DialogDescription>
        </DialogHeader>
        <form id="debt-form" onSubmit={onSubmit} className="grid gap-4" noValidate>
          {!debt && (
            <Controller
              control={form.control}
              name="direction"
              render={({ field }) => (
                <ToggleGroup
                  type="single"
                  variant="outline"
                  value={field.value}
                  onValueChange={(v) => v && field.onChange(v)}
                  className="w-full"
                  aria-label="Direction"
                >
                  <ToggleGroupItem value="borrowed" className="flex-1">
                    I borrowed
                  </ToggleGroupItem>
                  <ToggleGroupItem value="lent" className="flex-1">
                    I lent
                  </ToggleGroupItem>
                </ToggleGroup>
              )}
            />
          )}
          <div className="grid gap-4 sm:grid-cols-[1fr_180px]">
            <Field id="debt-counterparty" label={text.counterparty} error={errors.counterparty?.message} required>
              <Input
                placeholder={dir === "borrowed" ? "Ravi, HDFC Bank…" : "Kumar, Priya…"}
                autoComplete="off"
                {...fieldA11y("debt-counterparty", errors.counterparty?.message)}
                {...form.register("counterparty")}
              />
            </Field>
            <Field id="debt-type" label="Type">
              <Controller
                control={form.control}
                name="debt_type"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger id="debt-type" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {DEBT_TYPES.map((t) => (
                        <SelectItem key={t} value={t}>
                          {DEBT_TYPE_LABELS[t]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-[1fr_160px]">
            <Field
              id="debt-principal"
              label={text.amount}
              error={errors.principal?.message}
              hint={debt ? `The original amount. Record later amounts as “${text.addition.toLowerCase()}”.` : undefined}
              required
            >
              <AmountInput currency={currency} {...fieldA11y("debt-principal", errors.principal?.message)} {...form.register("principal")} />
            </Field>
            <Field id="debt-started" label={text.startedOn} error={errors.started_on?.message}>
              <Input type="date" className="h-12" {...fieldA11y("debt-started", errors.started_on?.message)} {...form.register("started_on")} />
            </Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="debt-due" label={text.dueDate} error={errors.due_date?.message} hint="Optional">
              <Input type="date" {...fieldA11y("debt-due", errors.due_date?.message)} {...form.register("due_date")} />
            </Field>
            <Field id="debt-installment" label="Installment / EMI" error={errors.installment_amount?.message} hint="Optional, per payment">
              <Input
                inputMode="decimal"
                placeholder="0"
                {...fieldA11y("debt-installment", errors.installment_amount?.message)}
                {...form.register("installment_amount")}
              />
            </Field>
          </div>
          <Field id="debt-rate" label="Interest rate" error={errors.interest_rate?.message} hint="Optional. Used to estimate monthly interest.">
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Input
                  inputMode="decimal"
                  placeholder="0"
                  className="pr-8"
                  {...fieldA11y("debt-rate", errors.interest_rate?.message)}
                  {...form.register("interest_rate")}
                />
                <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-sm text-muted-foreground">%</span>
              </div>
              <Controller
                control={form.control}
                name="interest_period"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger className="w-36" aria-label="Interest period">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="month">per month</SelectItem>
                      <SelectItem value="year">per year</SelectItem>
                    </SelectContent>
                  </Select>
                )}
              />
            </div>
          </Field>
          {dueDate ? (
            <div className="space-y-3 rounded-xl border border-border p-3">
              <label className="flex items-center justify-between gap-3 text-sm font-medium">
                Remind me before it&apos;s due
                <Controller
                  control={form.control}
                  name="reminders_enabled"
                  render={({ field }) => <Switch checked={field.value} onCheckedChange={field.onChange} />}
                />
              </label>
              {remindersOn && (
                <>
                  <Controller
                    control={form.control}
                    name="reminder_offsets"
                    render={({ field }) => <ReminderOffsets value={field.value} onChange={field.onChange} />}
                  />
                  <p className="text-xs text-muted-foreground">Sent at your default reminder time (Settings → Notifications).</p>
                </>
              )}
            </div>
          ) : null}
          <Field id="debt-notes" label="Notes" error={errors.notes?.message}>
            <Textarea rows={2} placeholder="What it was for, terms agreed…" {...fieldA11y("debt-notes", errors.notes?.message)} {...form.register("notes")} />
          </Field>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" form="debt-form" disabled={isSubmitting}>
            {isSubmitting && <Loader2 className="animate-spin" />} Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function emptyEntry(type: DebtEntryType): DebtEntryFormValues {
  return { entry_type: type, amount: "", interest_amount: "", entry_on: toISODate(), note: "", record_expense: true, payment_method_id: null };
}

/** Records repayments / further amounts and shows the history of a record. */
export function DebtEntryDialog({
  debt,
  type,
  onOpenChange,
}: {
  debt: DebtRow | null;
  type: DebtEntryType;
  onOpenChange: (open: boolean) => void;
}) {
  const history = useDebtEntries(debt?.id ?? null);
  const form = useForm<DebtEntryFormValues, unknown, DebtEntryInput>({
    resolver: zodResolver(debtEntrySchema),
    defaultValues: emptyEntry(type),
  });
  const { errors, isSubmitting } = form.formState;
  const [entryType, recordExpense] = useWatch({ control: form.control, name: ["entry_type", "record_expense"] });

  // Keyed on the id: background refreshes (focus, realtime) replace the row
  // object and must not wipe what the user is typing.
  const debtId = debt?.id ?? null;
  useEffect(() => {
    if (debtId) form.reset(emptyEntry(type));
  }, [debtId, type, form]);

  if (!debt) return null;

  const text = DIRECTION_TEXT[debt.direction];
  const currency = debt.currency;
  const isRepayment = entryType === "repayment";
  const canRecordExpense = isRepayment && debt.direction === "borrowed";

  const onSubmit = form.handleSubmit(async (values) => {
    const interest = values.entry_type === "repayment" ? (values.interest_amount ?? 0) : 0;
    if (values.entry_type === "repayment" && values.amount - interest > debt.outstanding + 0.005) {
      form.setError("amount", {
        message: `Only ${formatCurrency(debt.outstanding, currency)} is outstanding. If part of it was interest, enter that below.`,
      });
      return;
    }
    const recordsExpense = canRecordExpense && values.record_expense;
    try {
      await addDebtEntry(getSupabase(), {
        debtId: debt.id,
        type: values.entry_type,
        amount: values.amount,
        entryOn: values.entry_on,
        interest,
        note: values.note,
        recordExpense: recordsExpense,
        paymentMethodId: recordsExpense ? values.payment_method_id : null,
      });
      await Promise.all([refreshDebts(), recordsExpense ? refreshFinance() : null, history.mutate()]);
      const settled = values.entry_type === "repayment" && values.amount - interest >= debt.outstanding - 0.005;
      toast.success(
        settled
          ? debt.direction === "borrowed"
            ? `All repaid to ${debt.counterparty} 🎉`
            : `${debt.counterparty} has paid you back in full 🎉`
          : values.entry_type === "repayment"
            ? `${text.repayment} recorded${recordsExpense ? " and added to expenses" : ""}`
            : `${text.addition} recorded`,
      );
      if (settled) onOpenChange(false);
      else form.reset({ ...emptyEntry(values.entry_type), record_expense: values.record_expense, payment_method_id: values.payment_method_id });
    } catch (error) {
      toast.error(toErrorMessage(error));
    }
  });

  const quickFills: Array<{ label: string; amount: number }> = [];
  if (isRepayment && debt.outstanding > 0) {
    if (debt.installment_amount && debt.installment_amount < debt.outstanding) {
      quickFills.push({ label: `Installment ${formatCurrency(debt.installment_amount, currency)}`, amount: debt.installment_amount });
    }
    quickFills.push({ label: `Full ${formatCurrency(debt.outstanding, currency)}`, amount: debt.outstanding });
  }

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{debt.counterparty}</DialogTitle>
          <DialogDescription>
            {debt.outstanding > 0
              ? `${text.outstanding} ${formatCurrency(debt.outstanding, currency)} of ${formatCurrency(debt.principal + debt.additional_amount, currency)}`
              : "Fully settled"}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} className="grid gap-4" noValidate>
          <Controller
            control={form.control}
            name="entry_type"
            render={({ field }) => (
              <ToggleGroup type="single" variant="outline" value={field.value} onValueChange={(v) => v && field.onChange(v)} className="w-full">
                <ToggleGroupItem value="repayment" className="flex-1">
                  {text.repayment}
                </ToggleGroupItem>
                <ToggleGroupItem value="addition" className="flex-1">
                  {text.addition}
                </ToggleGroupItem>
              </ToggleGroup>
            )}
          />
          <div className="grid gap-4 sm:grid-cols-[1fr_160px]">
            <Field id="entry-amount" label={isRepayment ? "Amount paid" : "Amount"} error={errors.amount?.message} required>
              <AmountInput currency={currency} autoFocus {...fieldA11y("entry-amount", errors.amount?.message)} {...form.register("amount")} />
            </Field>
            <Field id="entry-date" label="Date" error={errors.entry_on?.message}>
              <Input type="date" className="h-12" {...fieldA11y("entry-date", errors.entry_on?.message)} {...form.register("entry_on")} />
            </Field>
          </div>
          {quickFills.length > 0 && (
            <div className="-mt-2 flex flex-wrap gap-1.5">
              {quickFills.map((q) => (
                <Button
                  key={q.label}
                  type="button"
                  size="xs"
                  variant="outline"
                  onClick={() => form.setValue("amount", String(q.amount), { shouldValidate: true })}
                >
                  {q.label}
                </Button>
              ))}
            </div>
          )}
          {isRepayment && (
            <Field
              id="entry-interest"
              label="Of which interest"
              error={errors.interest_amount?.message}
              hint="Optional. Interest doesn't reduce the balance."
            >
              <Input inputMode="decimal" placeholder="0" {...fieldA11y("entry-interest", errors.interest_amount?.message)} {...form.register("interest_amount")} />
            </Field>
          )}
          <Field id="entry-note" label="Note" error={errors.note?.message}>
            <Input {...fieldA11y("entry-note", errors.note?.message)} {...form.register("note")} />
          </Field>
          {canRecordExpense && (
            <>
              <label className="flex items-center gap-2 text-sm">
                <Controller
                  control={form.control}
                  name="record_expense"
                  render={({ field }) => <Checkbox checked={field.value} onCheckedChange={(v) => field.onChange(v === true)} />}
                />
                Also add as an expense in Finance (EMI &amp; Loans)
              </label>
              {recordExpense && (
                <Field id="entry-method" label="Paid with">
                  <Controller
                    control={form.control}
                    name="payment_method_id"
                    render={({ field }) => <PaymentMethodSelect id="entry-method" value={field.value} onChange={field.onChange} />}
                  />
                </Field>
              )}
            </>
          )}
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting && <Loader2 className="animate-spin" />} Save
          </Button>
        </form>

        <div className="space-y-2 border-t pt-4">
          <div className="flex items-baseline justify-between gap-2 text-xs text-muted-foreground">
            <span className="font-medium">History</span>
            <span className="tabular">
              {formatCurrency(principalRepaid(debt), currency)} repaid
              {debt.interest_paid > 0 && ` · ${formatCurrency(debt.interest_paid, currency)} interest`}
            </span>
          </div>
          {history.isLoading && !history.data ? (
            <ListSkeleton rows={3} />
          ) : (
            <ul className="max-h-64 divide-y divide-border overflow-y-auto">
              {history.data?.map((e) => (
                <EntryItem key={e.id} entry={e} debt={debt} onDeleted={() => void history.mutate()} />
              ))}
              <li className="flex items-center gap-2 py-2 text-sm">
                <span className="w-24 shrink-0 text-xs text-muted-foreground">{formatDate(debt.started_on)}</span>
                <span className="min-w-0 flex-1 truncate text-muted-foreground">{text.amount}</span>
                <span className="font-medium tabular">{formatCurrency(debt.principal, currency)}</span>
                <span className="size-6 shrink-0" aria-hidden />
              </li>
            </ul>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function EntryItem({
  entry,
  debt,
  onDeleted,
}: {
  entry: DebtEntryRow;
  debt: DebtRow;
  onDeleted: () => void;
}) {
  const text = DIRECTION_TEXT[debt.direction];
  const isRepayment = entry.entry_type === "repayment";
  const label = entry.note || (isRepayment ? text.repayment : text.addition);
  return (
    <li className="flex items-center gap-2 py-2 text-sm">
      <span className="w-24 shrink-0 text-xs text-muted-foreground">{formatDate(entry.entry_on)}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-muted-foreground">{label}</span>
        {(entry.interest_amount > 0 || entry.transaction_id) && (
          <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
            {entry.interest_amount > 0 && <span>incl. {formatCurrency(entry.interest_amount, debt.currency)} interest</span>}
            {entry.transaction_id && (
              <span className="inline-flex items-center gap-0.5">
                <Receipt className="size-3" aria-hidden /> in expenses
              </span>
            )}
          </span>
        )}
      </span>
      <span className={cn("font-medium tabular", isRepayment ? "text-positive" : "text-warning")}>
        {isRepayment ? "−" : "+"}
        {formatCurrency(entry.amount, debt.currency)}
      </span>
      <ConfirmDialog
        trigger={
          <Button variant="ghost" size="icon-xs" aria-label="Delete entry">
            <Trash2 />
          </Button>
        }
        title="Delete this entry?"
        description={
          entry.transaction_id
            ? "The balance is recalculated, and the expense it added to Finance is deleted too."
            : "The balance is recalculated."
        }
        onConfirm={async () => {
          try {
            await deleteDebtEntry(getSupabase(), entry.id);
            await Promise.all([refreshDebts(), entry.transaction_id ? refreshFinance() : null]);
            onDeleted();
          } catch (error) {
            toast.error(toErrorMessage(error));
          }
        }}
      />
    </li>
  );
}
