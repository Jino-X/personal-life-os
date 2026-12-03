"use client";

import { useState } from "react";
import { AlarmClock, BellOff, BellRing, Check, Clock, HandCoins, MoreHorizontal, Plus, Receipt, Repeat, X } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { ListSkeleton } from "@/components/shared/loading";
import { EmptyState, ErrorState } from "@/components/shared/states";
import { useUserId } from "@/components/providers/auth-provider";
import { offsetLabel } from "@/features/bills/components/reminder-offsets";
import { BILLS_KEY, refreshBills } from "@/features/bills/hooks";
import { useData } from "@/hooks/use-data";
import { getSupabase } from "@/lib/supabase/client";
import { toErrorMessage } from "@/lib/errors";
import { formatCurrency, formatDate, formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  cancelReminder,
  completeReminder,
  createReminder,
  listRecentReminders,
  listRemindersForBill,
  listUpcomingReminders,
  snoozeReminder,
  type ReminderWithBill,
} from "@/services/reminders";
import { useQuickActions } from "@/stores/quick-actions-store";
import type { BillReminderRow, BillRow } from "@/types/database";

function useUpcomingReminders() {
  return useData([BILLS_KEY, "reminders", "upcoming"], () => listUpcomingReminders(getSupabase()));
}

async function run(action: () => Promise<void>, message: string) {
  try {
    await action();
    await refreshBills();
    toast.success(message);
  } catch (error) {
    toast.error(toErrorMessage(error));
  }
}

export function RemindersPanel() {
  const open = useQuickActions((s) => s.open);
  const upcoming = useUpcomingReminders();
  const recent = useData([BILLS_KEY, "reminders", "recent"], () => listRecentReminders(getSupabase()));

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold">Scheduled</h2>
          <Button size="sm" onClick={() => open({ type: "reminder" })}>
            <Plus /> New reminder
          </Button>
        </div>
        {upcoming.error && !upcoming.data ? (
          <ErrorState error={upcoming.error} onRetry={() => void upcoming.mutate()} />
        ) : upcoming.isLoading && !upcoming.data ? (
          <ListSkeleton rows={5} />
        ) : !upcoming.data?.length ? (
          <EmptyState
            icon={AlarmClock}
            title="No reminders scheduled"
            description="Bills with a due date get reminders automatically. You can also add one-time or recurring reminders."
            action={
              <Button size="sm" onClick={() => open({ type: "reminder" })}>
                Add reminder
              </Button>
            }
          />
        ) : (
          <ul className="divide-y divide-border rounded-xl border border-border bg-card">
            {upcoming.data.map((r) => (
              <ReminderItem key={r.id} reminder={r} />
            ))}
          </ul>
        )}
      </section>

      <section>
        <h2 className="mb-3 text-sm font-semibold">Recently delivered</h2>
        {recent.isLoading && !recent.data ? (
          <ListSkeleton rows={4} />
        ) : !recent.data?.length ? (
          <p className="text-sm text-muted-foreground">Delivered reminders appear here.</p>
        ) : (
          <ul className="space-y-1">
            {recent.data.map((r) => (
              <li key={r.id} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm">
                {r.status === "sent" ? (
                  <BellRing className="size-4 text-positive" aria-label="Sent" />
                ) : r.status === "done" ? (
                  <Check className="size-4 text-positive" aria-label="Done" />
                ) : (
                  <BellOff className="size-4 text-muted-foreground" aria-label={r.status} />
                )}
                <span className="min-w-0 flex-1 truncate">{r.title}</span>
                <span className="shrink-0 text-xs text-muted-foreground">{formatDateTime(r.sent_at ?? r.remind_at)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function ReminderItem({ reminder }: { reminder: ReminderWithBill }) {
  const supabase = getSupabase();
  return (
    <li className="flex items-center gap-3 px-3 py-2.5">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted">
        {reminder.bill_id ? (
          <Receipt className="size-4 text-muted-foreground" />
        ) : reminder.debt_id ? (
          <HandCoins className="size-4 text-muted-foreground" />
        ) : (
          <AlarmClock className="size-4 text-muted-foreground" />
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <span className="truncate text-sm font-medium">{reminder.title}</span>
          {reminder.recurrence !== "none" && <Repeat className="size-3 text-muted-foreground" aria-label={`Repeats ${reminder.recurrence}`} />}
        </span>
        <span className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            <Clock className="size-3" /> {formatDateTime(reminder.remind_at)}
          </span>
          {reminder.offset_days !== null && <span>{offsetLabel(reminder.offset_days)}</span>}
          {reminder.bills?.amount != null && <span>{formatCurrency(reminder.bills.amount, reminder.bills.currency)}</span>}
          {reminder.kind === "custom" && <Badge variant="outline" className="h-4 px-1 text-[10px]">Custom</Badge>}
        </span>
      </span>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${reminder.title}`}>
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => void run(() => snoozeReminder(supabase, reminder.id, 60), "Snoozed for 1 hour")}>
            <AlarmClock /> Snooze 1 hour
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => void run(() => snoozeReminder(supabase, reminder.id, 60 * 24), "Snoozed until tomorrow")}>
            <AlarmClock /> Snooze 1 day
          </DropdownMenuItem>
          {reminder.kind === "standalone" && (
            <DropdownMenuItem onSelect={() => void run(() => completeReminder(supabase, reminder.id), "Marked done")}>
              <Check /> Mark done
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onSelect={() => void run(() => cancelReminder(supabase, reminder.id), "Reminder cancelled")}>
            <X /> Cancel reminder
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );
}

/** Reminder list + custom date/time reminders inside the bill detail sheet. */
export function BillRemindersSection({ bill }: { bill: BillRow }) {
  const userId = useUserId();
  const reminders = useData([BILLS_KEY, "bill-reminders", bill.id], () => listRemindersForBill(getSupabase(), bill.id));
  const [at, setAt] = useState("");

  if (bill.status !== "unpaid") return null;

  const addCustom = async () => {
    const when = new Date(at);
    if (Number.isNaN(when.getTime()) || when.getTime() < Date.now()) {
      toast.error("Pick a future date and time.");
      return;
    }
    await run(async () => {
      await createReminder(getSupabase(), {
        user_id: userId!,
        bill_id: bill.id,
        kind: "custom",
        title: bill.title,
        remind_at: when.toISOString(),
      });
      setAt("");
      void reminders.mutate();
    }, "Custom reminder added");
  };

  return (
    <div className="space-y-3 rounded-xl border border-border p-3">
      <p className="text-sm font-medium">Reminders</p>
      {!bill.reminders_enabled ? (
        <p className="text-xs text-muted-foreground">Reminders are off for this bill. Edit the bill to turn them on.</p>
      ) : !bill.due_date ? (
        <p className="text-xs text-muted-foreground">Add a due date to schedule reminders.</p>
      ) : null}
      <ul className="space-y-1">
        {(reminders.data ?? []).map((r: BillReminderRow) => (
          <li key={r.id} className="flex items-center gap-2 text-xs">
            <BellRing className={cn("size-3.5", r.status === "sent" ? "text-positive" : "text-muted-foreground")} />
            <span className="flex-1">
              {formatDateTime(r.remind_at)} {r.offset_days !== null ? `· ${offsetLabel(r.offset_days)}` : "· custom"}
            </span>
            <span className="text-muted-foreground capitalize">{r.status}</span>
            {r.status === "pending" && (
              <Button
                variant="ghost"
                size="icon-xs"
                aria-label="Cancel reminder"
                onClick={() => void run(async () => { await cancelReminder(getSupabase(), r.id); void reminders.mutate(); }, "Reminder cancelled")}
              >
                <X />
              </Button>
            )}
          </li>
        ))}
      </ul>
      <div className="flex items-center gap-2">
        <Input type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} className="h-8" aria-label="Custom reminder time" />
        <Button size="sm" variant="outline" onClick={() => void addCustom()} disabled={!at}>
          <Plus /> Add
        </Button>
      </div>
      {bill.due_date && <p className="text-[11px] text-muted-foreground">Due {formatDate(bill.due_date)}.</p>}
    </div>
  );
}
