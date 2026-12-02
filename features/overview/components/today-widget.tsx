"use client";

import Link from "next/link";
import { AlarmClock, ArrowRight, CalendarCheck2, Plus, Receipt } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ListSkeleton } from "@/components/shared/loading";
import { EmptyState } from "@/components/shared/states";
import { BILLS_KEY, useBills } from "@/features/bills/hooks";
import { useData } from "@/hooks/use-data";
import { getSupabase } from "@/lib/supabase/client";
import { addDays, formatCurrency, toISODate } from "@/lib/format";
import { listRemindersBetween } from "@/services/reminders";
import { useQuickActions } from "@/stores/quick-actions-store";

/** Today's reminders plus bills due today or overdue. */
export function TodayWidget() {
  const open = useQuickActions((s) => s.open);
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const end = addDays(start, 1);
  const today = toISODate(start);
  const reminders = useData([BILLS_KEY, "today-reminders", today], () =>
    listRemindersBetween(getSupabase(), start.toISOString(), end.toISOString()),
  );
  const overdue = useBills("overdue");
  const unpaid = useBills("upcoming");
  const dueToday = (unpaid.data ?? []).filter((b) => b.due_date === today);
  const loading = (reminders.isLoading && !reminders.data) || (overdue.isLoading && !overdue.data);
  const standalone = (reminders.data ?? []).filter((r) => r.kind === "standalone");
  const items = [
    ...(overdue.data ?? []).map((b) => ({ id: b.id, title: b.title, meta: "Overdue", href: `/bills?bill=${b.id}`, tone: "text-destructive", amount: b.amount, currency: b.currency, icon: Receipt })),
    ...dueToday.map((b) => ({ id: b.id, title: b.title, meta: "Due today", href: `/bills?bill=${b.id}`, tone: "text-warning", amount: b.amount, currency: b.currency, icon: Receipt })),
    ...standalone.map((r) => ({
      id: r.id,
      title: r.title,
      meta: new Date(r.remind_at).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" }),
      href: "/bills?tab=reminders",
      tone: r.status === "done" ? "text-positive" : "text-muted-foreground",
      amount: null,
      currency: "INR",
      icon: AlarmClock,
    })),
  ];

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm font-semibold">Today&apos;s tasks &amp; reminders</CardTitle>
        <CardAction>
          <Button variant="ghost" size="icon-sm" aria-label="Add reminder" onClick={() => open({ type: "reminder" })}>
            <Plus />
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent>
        {loading ? (
          <ListSkeleton rows={3} />
        ) : items.length === 0 ? (
          <EmptyState icon={CalendarCheck2} title="Nothing due today" description="Enjoy the calm." className="py-6" />
        ) : (
          <ul className="divide-y divide-border">
            {items.map((item) => {
              const Icon = item.icon;
              return (
                <li key={item.id}>
                  <Link href={item.href} className="flex items-center gap-3 rounded-md py-2.5 outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
                    <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{item.title}</span>
                      <span className={`text-xs ${item.tone}`}>{item.meta}</span>
                    </span>
                    {item.amount !== null && <span className="text-sm font-semibold tabular">{formatCurrency(item.amount, item.currency)}</span>}
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
        <Button variant="ghost" size="sm" className="mt-2 w-full" asChild>
          <Link href="/bills?tab=reminders">
            All reminders <ArrowRight />
          </Link>
        </Button>
      </CardContent>
    </Card>
  );
}
