"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Field } from "@/components/shared/field";
import { useUserId } from "@/components/providers/auth-provider";
import { ReminderOffsets } from "@/features/bills/components/reminder-offsets";
import { refreshBills } from "@/features/bills/hooks";
import { useCurrency } from "@/hooks/use-profile";
import { getSupabase } from "@/lib/supabase/client";
import { toErrorMessage } from "@/lib/errors";
import { addDays, toISODate } from "@/lib/format";
import { BILL_TYPE_LABELS } from "@/schemas/bill";
import { createBill } from "@/services/bills";
import { createReminder } from "@/services/reminders";
import type { BillRecurrence, BillType, ReminderRecurrence } from "@/types/database";

const BILL_KINDS: BillType[] = ["electricity", "internet", "phone", "rent", "credit_card", "subscription", "insurance", "loan", "water", "gas", "custom"];

export type ReminderDefaults = { title?: string; due_date?: string; bill_type?: string; amount?: number };

/**
 * Creates either a bill-style reminder (electricity, internet, rent, credit
 * card, subscription, custom …) with a due date and "N days before" schedule,
 * or a simple one-time/recurring reminder at a specific date and time.
 */
export function ReminderDialog({
  open,
  onOpenChange,
  defaults,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaults?: ReminderDefaults;
}) {
  const userId = useUserId();
  const currency = useCurrency();
  const [kind, setKind] = useState<BillType | "simple">("electricity");
  const [title, setTitle] = useState("");
  const [dueDate, setDueDate] = useState(toISODate(addDays(new Date(), 7)));
  const [time, setTime] = useState("09:00");
  const [amount, setAmount] = useState("");
  const [billRecurrence, setBillRecurrence] = useState<BillRecurrence>("monthly");
  const [simpleRecurrence, setSimpleRecurrence] = useState<ReminderRecurrence>("none");
  const [offsets, setOffsets] = useState<number[]>([0, 1, 3]);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const type = (defaults?.bill_type as BillType | undefined) ?? "electricity";
    queueMicrotask(() => {
      setKind(BILL_KINDS.includes(type) ? type : "custom");
      setTitle(defaults?.title ?? "");
      setDueDate(defaults?.due_date ?? toISODate(addDays(new Date(), 7)));
      setAmount(defaults?.amount ? String(defaults.amount) : "");
      setTime("09:00");
      setBillRecurrence(type === "custom" ? "none" : "monthly");
      setSimpleRecurrence("none");
      setOffsets([0, 1, 3]);
      setNotes("");
      setError(null);
    });
  }, [open, defaults]);

  const submit = async () => {
    if (!userId) return;
    const name = title.trim() || (kind === "simple" ? "" : BILL_TYPE_LABELS[kind]);
    if (!name) return setError("Give the reminder a title.");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) return setError("Pick a date.");
    const value = amount ? Number.parseFloat(amount.replace(/[^\d.]/g, "")) : null;
    if (amount && !(value !== null && value >= 0)) return setError("Enter a valid amount or leave it empty.");
    setBusy(true);
    setError(null);
    try {
      if (kind === "simple") {
        const remindAt = new Date(`${dueDate}T${time || "09:00"}:00`);
        if (remindAt.getTime() < Date.now() - 60_000) throw new Error("Pick a time in the future.");
        await createReminder(getSupabase(), {
          user_id: userId,
          kind: "standalone",
          title: name,
          notes: notes.trim() || null,
          remind_at: remindAt.toISOString(),
          recurrence: simpleRecurrence,
        });
      } else {
        if (!offsets.length) throw new Error("Choose at least one reminder time.");
        await createBill(getSupabase(), {
          user_id: userId,
          title: name,
          bill_type: kind,
          amount: value,
          currency,
          due_date: dueDate,
          recurrence: billRecurrence,
          reminders_enabled: true,
          reminder_offsets: offsets,
          reminder_time: time || null,
          description: notes.trim() || null,
        });
      }
      await refreshBills();
      toast.success("Reminder scheduled");
      onOpenChange(false);
    } catch (e) {
      setError(toErrorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Add reminder</DialogTitle>
          <DialogDescription>Bills with a due date, or a simple reminder at a set time.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <Field id="reminder-kind" label="What is it for?">
            <Select value={kind} onValueChange={(v) => setKind(v as BillType | "simple")}>
              <SelectTrigger id="reminder-kind" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {BILL_KINDS.map((t) => (
                  <SelectItem key={t} value={t}>
                    {BILL_TYPE_LABELS[t]}
                  </SelectItem>
                ))}
                <SelectItem value="simple">Simple reminder (date & time)</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <Field id="reminder-title" label="Title">
            <Input
              id="reminder-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={kind === "simple" ? "Call the bank" : `${BILL_TYPE_LABELS[kind]} bill`}
            />
          </Field>
          <div className="grid grid-cols-2 gap-4">
            <Field id="reminder-date" label={kind === "simple" ? "Date" : "Due date"}>
              <Input id="reminder-date" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
            </Field>
            <Field id="reminder-time" label="Time">
              <Input id="reminder-time" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
            </Field>
          </div>
          {kind === "simple" ? (
            <Field id="reminder-repeat" label="Repeats">
              <Select value={simpleRecurrence} onValueChange={(v) => setSimpleRecurrence(v as ReminderRecurrence)}>
                <SelectTrigger id="reminder-repeat" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">One time</SelectItem>
                  <SelectItem value="daily">Daily</SelectItem>
                  <SelectItem value="weekly">Weekly</SelectItem>
                  <SelectItem value="monthly">Monthly</SelectItem>
                  <SelectItem value="yearly">Yearly</SelectItem>
                </SelectContent>
              </Select>
            </Field>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-4">
                <Field id="reminder-amount" label="Amount (optional)">
                  <Input id="reminder-amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
                </Field>
                <Field id="reminder-bill-repeat" label="Repeats">
                  <Select value={billRecurrence} onValueChange={(v) => setBillRecurrence(v as BillRecurrence)}>
                    <SelectTrigger id="reminder-bill-repeat" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">One time</SelectItem>
                      <SelectItem value="weekly">Weekly</SelectItem>
                      <SelectItem value="monthly">Monthly</SelectItem>
                      <SelectItem value="quarterly">Quarterly</SelectItem>
                      <SelectItem value="yearly">Yearly</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>
              </div>
              <Field id="reminder-offsets" label="Remind me">
                <ReminderOffsets value={offsets} onChange={setOffsets} />
              </Field>
            </>
          )}
          <Field id="reminder-notes" label="Notes">
            <Textarea id="reminder-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </Field>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={() => void submit()} disabled={busy}>
            {busy && <Loader2 className="animate-spin" />} Save reminder
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
