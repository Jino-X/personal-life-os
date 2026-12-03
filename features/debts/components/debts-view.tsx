"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  CreditCard,
  Gem,
  HandCoins,
  Landmark,
  MoreHorizontal,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  Users,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { CardGridSkeleton } from "@/components/shared/loading";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { EmptyState, ErrorState } from "@/components/shared/states";
import { DebtDueBadge } from "@/features/debts/components/debt-due-badge";
import { DebtEntryDialog, DebtFormDialog } from "@/features/debts/components/debt-dialogs";
import { refreshDebts, useDebts } from "@/features/debts/hooks";
import { monthlyInterest, principalRepaid, repaidPercent, summarizeDebts, totalAmount } from "@/features/debts/lib/summary";
import { useCurrency } from "@/hooks/use-profile";
import { getSupabase } from "@/lib/supabase/client";
import { toErrorMessage } from "@/lib/errors";
import { formatCurrency, formatDate, formatPercent, toISODate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { deleteDebt, updateDebt } from "@/services/debts";
import { DEBT_TYPE_LABELS, DIRECTION_TEXT } from "@/schemas/debt";
import type { DebtDirection, DebtEntryType, DebtRow, DebtType } from "@/types/database";

const TYPE_ICONS: Record<DebtType, LucideIcon> = {
  personal: Users,
  bank_loan: Landmark,
  gold_loan: Gem,
  credit_card: CreditCard,
  other: HandCoins,
};

const DIRECTIONS: DebtDirection[] = ["borrowed", "lent"];

export function DebtsView() {
  const router = useRouter();
  const params = useSearchParams();
  const currency = useCurrency();
  const [showSettled, setShowSettled] = useState(false);
  const [editing, setEditing] = useState<{ debt: DebtRow | null; direction: DebtDirection } | null>(null);
  const [entry, setEntry] = useState<{ debtId: string; type: DebtEntryType } | null>(null);

  const tabParam = params.get("tab");
  const tab: DebtDirection = tabParam === "lent" ? "lent" : "borrowed";

  // Deep links: notifications and the dashboard open a record (?debt=…), and
  // "?action=new" / "?action=new-lent" open the form. While such a dialog is
  // open the URL is its source of truth; closing it clears the parameter.
  const linkedDebt = params.get("debt");
  const action = params.get("action");
  const linkedForm =
    action === "new" || action === "new-lent" ? { debt: null, direction: action === "new-lent" ? ("lent" as const) : ("borrowed" as const) } : null;

  // A linked record may already be settled, so include settled ones while it is open.
  const includeSettled = showSettled || linkedDebt !== null;
  const debts = useDebts(includeSettled);
  const list = debts.data ?? [];
  const summary = summarizeDebts(list);
  const loading = debts.isLoading && !debts.data;

  const entryTarget = entry ?? (linkedDebt ? { debtId: linkedDebt, type: "repayment" as const } : null);
  // Look the record up on every render so the dialog shows the live balance.
  const entryDebt = entryTarget ? (list.find((d) => d.id === entryTarget.debtId) ?? null) : null;
  const formTarget = editing ?? linkedForm;

  const setTab = (value: string) => {
    const next = new URLSearchParams(params.toString());
    next.set("tab", value);
    router.replace(`/debts?${next.toString()}`, { scroll: false });
  };

  /** Drops ?debt / ?action without a navigation (Next.js syncs useSearchParams). */
  const clearLink = (direction: DebtDirection) => {
    if (linkedDebt || action) window.history.replaceState(null, "", `/debts?tab=${direction}`);
  };

  useEffect(() => {
    if (linkedDebt && debts.data && !debts.data.some((d) => d.id === linkedDebt)) {
      toast.info("That record no longer exists.");
      window.history.replaceState(null, "", "/debts");
    }
  }, [linkedDebt, debts.data]);

  const counts = { borrowed: list.filter((d) => d.direction === "borrowed").length, lent: list.filter((d) => d.direction === "lent").length };
  const { borrowed, lent } = summary;
  const next = borrowed.next;

  return (
    <div>
      <PageHeader
        title="Borrowed & Lent"
        description="Money you owe and money owed to you: repayments, interest and due dates."
        actions={
          <>
            <Button variant="outline" onClick={() => setEditing({ debt: null, direction: "lent" })}>
              <ArrowUpRight /> I lent
            </Button>
            <Button onClick={() => setEditing({ debt: null, direction: "borrowed" })}>
              <ArrowDownLeft /> I borrowed
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label="You owe"
          value={formatCurrency(borrowed.outstanding, currency)}
          hint={
            borrowed.count
              ? `${borrowed.count} active${borrowed.interestPerMonth > 0 ? ` · ≈${formatCurrency(borrowed.interestPerMonth, currency)} interest/month` : ""}`
              : "Nothing borrowed"
          }
          icon={ArrowDownLeft}
          tone="negative"
          loading={loading}
        />
        <StatCard
          label="Owed to you"
          value={formatCurrency(lent.outstanding, currency)}
          hint={lent.count ? `${lent.count} ${lent.count === 1 ? "person" : "people"}` : "Nothing lent"}
          icon={ArrowUpRight}
          tone="positive"
          loading={loading}
        />
        <StatCard
          label="You repay in 30 days"
          value={formatCurrency(borrowed.dueSoon, currency)}
          hint={next?.due_date ? `Next: ${next.counterparty}, ${formatDate(next.due_date, { day: "numeric", month: "short" })}` : "No due dates coming up"}
          icon={CalendarClock}
          tone="info"
          loading={loading}
        />
        <StatCard
          label="Overdue"
          value={formatCurrency(borrowed.overdue, currency)}
          hint={
            lent.overdue > 0
              ? `${formatCurrency(lent.overdue, currency)} owed to you is overdue`
              : borrowed.overdueCount
                ? `${borrowed.overdueCount} past the due date`
                : "Nothing overdue"
          }
          icon={AlertCircle}
          tone={borrowed.overdue > 0 || lent.overdue > 0 ? "warning" : "default"}
          loading={loading}
        />
      </div>

      <Tabs value={tab} onValueChange={setTab} className="mt-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <TabsList>
            {DIRECTIONS.map((d) => (
              <TabsTrigger key={d} value={d}>
                {DIRECTION_TEXT[d].label}
                {counts[d] > 0 && (
                  <Badge variant="secondary" className="h-4 px-1.5 text-[10px] tabular">
                    {counts[d]}
                  </Badge>
                )}
              </TabsTrigger>
            ))}
          </TabsList>
          <div className="flex items-center gap-2">
            <Switch id="show-settled" checked={showSettled} onCheckedChange={setShowSettled} />
            <Label htmlFor="show-settled" className="text-xs text-muted-foreground">
              Show settled
            </Label>
          </div>
        </div>

        {DIRECTIONS.map((direction) => {
          const items = list.filter((d) => d.direction === direction);
          return (
            <TabsContent key={direction} value={direction} className="mt-4">
              {debts.error && !debts.data ? (
                <ErrorState error={debts.error} onRetry={() => void debts.mutate()} />
              ) : loading ? (
                <CardGridSkeleton count={3} />
              ) : items.length === 0 ? (
                <EmptyState
                  icon={HandCoins}
                  title={direction === "borrowed" ? "Nothing borrowed" : "Nothing lent"}
                  description={
                    direction === "borrowed"
                      ? "Add money you've borrowed from friends, family or a bank to track repayments, interest and what's left."
                      : "Add money you've lent to keep track of who owes you and what they've paid back."
                  }
                  action={
                    <Button size="sm" onClick={() => setEditing({ debt: null, direction })}>
                      <Plus /> {direction === "borrowed" ? "Add borrowed money" : "Add lent money"}
                    </Button>
                  }
                />
              ) : (
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                  {items.map((debt) => (
                    <DebtCard
                      key={debt.id}
                      debt={debt}
                      onEdit={() => setEditing({ debt, direction: debt.direction })}
                      onEntry={(type) => setEntry({ debtId: debt.id, type })}
                    />
                  ))}
                </div>
              )}
            </TabsContent>
          );
        })}
      </Tabs>

      <DebtFormDialog
        open={formTarget !== null}
        debt={formTarget?.debt ?? null}
        direction={formTarget?.direction ?? tab}
        currency={currency}
        onOpenChange={(open) => {
          if (open) return;
          setEditing(null);
          clearLink(formTarget?.direction ?? tab);
        }}
      />
      <DebtEntryDialog
        debt={entryDebt}
        type={entryTarget?.type ?? "repayment"}
        onOpenChange={(open) => {
          if (open) return;
          setEntry(null);
          clearLink(entryDebt?.direction ?? tab);
        }}
      />
    </div>
  );
}

function DebtCard({ debt, onEdit, onEntry }: { debt: DebtRow; onEdit: () => void; onEntry: (type: DebtEntryType) => void }) {
  const text = DIRECTION_TEXT[debt.direction];
  const Icon = TYPE_ICONS[debt.debt_type];
  const pct = repaidPercent(debt);
  const interest = monthlyInterest(debt);
  const settled = debt.status === "settled";

  const setStatus = async (status: DebtRow["status"]) => {
    try {
      await updateDebt(getSupabase(), debt.id, { status, settled_on: status === "settled" ? toISODate() : null });
      await refreshDebts();
      toast.success(status === "settled" ? "Marked as settled" : "Reopened");
    } catch (error) {
      toast.error(toErrorMessage(error));
    }
  };

  const details = [
    `${formatCurrency(principalRepaid(debt), debt.currency)} ${debt.direction === "borrowed" ? "repaid" : "received"}`,
    debt.interest_paid > 0 && `${formatCurrency(debt.interest_paid, debt.currency)} interest`,
    debt.interest_rate !== null && debt.interest_rate > 0 && `${formatPercent(debt.interest_rate, debt.interest_rate % 1 ? 1 : 0)}/${debt.interest_period}`,
    debt.installment_amount && `EMI ${formatCurrency(debt.installment_amount, debt.currency)}`,
  ].filter(Boolean);

  return (
    <Card className={cn("animate-fade-in", settled && "opacity-75")}>
      <CardContent className="space-y-4">
        <div className="flex items-start gap-3">
          <span
            className={cn(
              "flex size-10 shrink-0 items-center justify-center rounded-xl",
              debt.direction === "borrowed" ? "bg-warning/12 text-warning" : "bg-info/12 text-info",
            )}
          >
            <Icon className="size-5" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate font-medium">{debt.counterparty}</p>
            <p className="truncate text-xs text-muted-foreground">
              {DEBT_TYPE_LABELS[debt.debt_type]} · since {formatDate(debt.started_on)}
            </p>
          </div>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${debt.counterparty}`}>
                <MoreHorizontal />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={onEdit}>
                <Pencil /> Edit
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => onEntry("addition")}>
                <Plus /> {text.addition}
              </DropdownMenuItem>
              {settled ? (
                debt.outstanding > 0 && (
                  <DropdownMenuItem onSelect={() => void setStatus("active")}>
                    <RotateCcw /> Reopen
                  </DropdownMenuItem>
                )
              ) : (
                <ConfirmDialog
                  trigger={
                    <DropdownMenuItem onSelect={(e) => e.preventDefault()}>
                      <CheckCircle2 /> Mark as settled
                    </DropdownMenuItem>
                  }
                  title={`Mark “${debt.counterparty}” as settled?`}
                  description={`${formatCurrency(debt.outstanding, debt.currency)} is still outstanding. Settle it anyway (for example, if the rest was forgiven)? Its reminders stop.`}
                  confirmLabel="Mark settled"
                  destructive={false}
                  onConfirm={() => setStatus("settled")}
                />
              )}
              <DropdownMenuSeparator />
              <ConfirmDialog
                trigger={
                  <DropdownMenuItem variant="destructive" onSelect={(e) => e.preventDefault()}>
                    <Trash2 /> Delete
                  </DropdownMenuItem>
                }
                title={`Delete “${debt.counterparty}”?`}
                description="This deletes the record, its payment history and its reminders. Expenses already added to Finance are kept."
                onConfirm={async () => {
                  try {
                    await deleteDebt(getSupabase(), debt.id);
                    await refreshDebts();
                  } catch (error) {
                    toast.error(toErrorMessage(error));
                  }
                }}
              />
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xl font-semibold tabular">{formatCurrency(Math.max(debt.outstanding, 0), debt.currency)}</span>
            <span className="text-xs text-muted-foreground tabular">of {formatCurrency(totalAmount(debt), debt.currency)}</span>
          </div>
          <Progress
            value={pct}
            className={cn("h-2", settled && "[&>div]:bg-positive")}
            aria-label={`${Math.round(pct)}% ${debt.direction === "borrowed" ? "repaid" : "received"}`}
          />
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <DebtDueBadge debt={debt} />
            {interest !== null && (
              <span className="text-xs text-muted-foreground tabular">≈{formatCurrency(interest, debt.currency)} interest/month</span>
            )}
          </div>
          <p className="text-xs text-muted-foreground tabular">{details.join(" · ")}</p>
          {debt.notes && <p className="line-clamp-2 text-xs text-muted-foreground">{debt.notes}</p>}
        </div>

        <Button variant={settled ? "ghost" : "secondary"} className="w-full" onClick={() => onEntry("repayment")}>
          {settled ? "View history" : text.recordRepayment}
        </Button>
      </CardContent>
    </Card>
  );
}
