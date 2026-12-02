"use client";

import { useState } from "react";
import { Archive, ArchiveRestore, CalendarClock, MoreHorizontal, Pencil, PiggyBank, Plus, Target, Trash2, TrendingUp, Wallet } from "lucide-react";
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
import { Progress } from "@/components/ui/progress";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { ChartCard } from "@/components/charts/chart-primitives";
import { SavingsTrendChart } from "@/components/charts/finance-charts";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { CardGridSkeleton } from "@/components/shared/loading";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { EmptyState, ErrorState } from "@/components/shared/states";
import { ContributionDialog, GoalFormDialog } from "@/features/savings/components/goal-dialogs";
import { refreshSavings, useGoals, useSavingsTrend } from "@/features/savings/hooks";
import { useCurrency } from "@/hooks/use-profile";
import { getSupabase } from "@/lib/supabase/client";
import { toErrorMessage } from "@/lib/errors";
import { daysUntil, formatCurrency, formatDate, formatPercent } from "@/lib/format";
import { NamedIcon } from "@/lib/icons";
import { deleteGoal, updateGoal } from "@/services/savings";
import type { SavingsGoalRow } from "@/types/database";

export function SavingsView() {
  const currency = useCurrency();
  const [showArchived, setShowArchived] = useState(false);
  const goals = useGoals(showArchived);
  const trend = useSavingsTrend(12);
  const [editing, setEditing] = useState<SavingsGoalRow | "new" | null>(null);
  const [contributing, setContributing] = useState<{ goal: SavingsGoalRow; direction: "deposit" | "withdraw" } | null>(null);

  const list = goals.data ?? [];
  const active = list.filter((g) => g.status !== "archived");
  const saved = active.reduce((s, g) => s + g.current_amount, 0);
  const target = active.reduce((s, g) => s + g.target_amount, 0);
  const thisMonth = trend.data?.at(-1)?.contributed ?? 0;

  return (
    <div>
      <PageHeader
        title="Savings Goals"
        description="Set targets and track progress toward them."
        actions={
          <Button onClick={() => setEditing("new")}>
            <Plus /> New goal
          </Button>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Total saved" value={formatCurrency(saved, currency)} icon={PiggyBank} tone="primary" loading={goals.isLoading && !goals.data} />
        <StatCard label="Total target" value={formatCurrency(target, currency)} icon={Target} loading={goals.isLoading && !goals.data} />
        <StatCard
          label="Overall progress"
          value={formatPercent(target ? (saved / target) * 100 : 0)}
          icon={TrendingUp}
          tone="positive"
          loading={goals.isLoading && !goals.data}
        />
        <StatCard
          label="Added this month"
          value={formatCurrency(thisMonth, currency)}
          icon={Wallet}
          tone="info"
          loading={trend.isLoading && !trend.data}
        />
      </div>

      <div className="mt-6 mb-3 flex items-center justify-between">
        <h2 className="text-sm font-semibold">Goals</h2>
        <div className="flex items-center gap-2">
          <Switch id="show-archived" checked={showArchived} onCheckedChange={setShowArchived} />
          <Label htmlFor="show-archived" className="text-xs text-muted-foreground">
            Show archived
          </Label>
        </div>
      </div>

      {goals.error && !goals.data ? (
        <ErrorState error={goals.error} onRetry={() => void goals.mutate()} />
      ) : goals.isLoading && !goals.data ? (
        <CardGridSkeleton count={3} />
      ) : list.length === 0 ? (
        <EmptyState
          icon={PiggyBank}
          title="No savings goals yet"
          description="Create a goal like an emergency fund or a trip and add money to it as you save."
          action={
            <Button size="sm" onClick={() => setEditing("new")}>
              Create your first goal
            </Button>
          }
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {list.map((goal) => (
            <GoalCard
              key={goal.id}
              goal={goal}
              currency={currency}
              onEdit={() => setEditing(goal)}
              onContribute={(direction) => setContributing({ goal, direction })}
            />
          ))}
        </div>
      )}

      <ChartCard
        className="mt-6"
        title="Savings trend"
        description="Cumulative total across goals over the last 12 months."
        loading={trend.isLoading && !trend.data}
        empty={!trend.data?.some((r) => r.cumulative !== 0)}
        emptyLabel="Add money to a goal to see your trend."
      >
        <SavingsTrendChart data={trend.data ?? []} currency={currency} />
      </ChartCard>

      <GoalFormDialog
        open={editing !== null}
        goal={editing === "new" ? null : editing}
        currency={currency}
        onOpenChange={(open) => !open && setEditing(null)}
      />
      <ContributionDialog
        goal={contributing?.goal ?? null}
        direction={contributing?.direction ?? "deposit"}
        currency={currency}
        onOpenChange={(open) => !open && setContributing(null)}
      />
    </div>
  );
}

function GoalCard({
  goal,
  currency,
  onEdit,
  onContribute,
}: {
  goal: SavingsGoalRow;
  currency: string;
  onEdit: () => void;
  onContribute: (direction: "deposit" | "withdraw") => void;
}) {
  const pct = goal.target_amount ? Math.min((goal.current_amount / goal.target_amount) * 100, 100) : 0;
  const remaining = Math.max(goal.target_amount - goal.current_amount, 0);
  const days = goal.target_date ? daysUntil(goal.target_date) : null;
  const monthsLeft = days !== null && days > 0 ? Math.max(days / 30.44, 1) : null;
  const perMonth = monthsLeft && remaining > 0 ? remaining / monthsLeft : null;

  const setStatus = async (status: SavingsGoalRow["status"]) => {
    try {
      await updateGoal(getSupabase(), goal.id, { status });
      await refreshSavings();
    } catch (error) {
      toast.error(toErrorMessage(error));
    }
  };

  return (
    <Card className="animate-fade-in">
      <CardContent className="space-y-4">
        <div className="flex items-start gap-3">
          <span
            className="flex size-10 shrink-0 items-center justify-center rounded-xl"
            style={{ backgroundColor: `${goal.color}22`, color: goal.color }}
          >
            <NamedIcon icon={goal.icon} className="size-5" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate font-medium">{goal.name}</p>
            <p className="text-xs text-muted-foreground">
              {goal.status === "completed" ? (
                <Badge className="bg-positive/15 text-positive">Completed 🎉</Badge>
              ) : goal.status === "archived" ? (
                <Badge variant="outline">Archived</Badge>
              ) : goal.target_date ? (
                <span className="inline-flex items-center gap-1">
                  <CalendarClock className="size-3" /> {formatDate(goal.target_date)}
                  {days !== null && (days >= 0 ? ` · ${days} days left` : " · past due")}
                </span>
              ) : (
                "No deadline"
              )}
            </p>
          </div>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${goal.name}`}>
                <MoreHorizontal />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={onEdit}>
                <Pencil /> Edit
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => onContribute("withdraw")} disabled={goal.current_amount <= 0}>
                <Wallet /> Withdraw
              </DropdownMenuItem>
              {goal.status === "archived" ? (
                <DropdownMenuItem onSelect={() => void setStatus("active")}>
                  <ArchiveRestore /> Restore
                </DropdownMenuItem>
              ) : (
                <DropdownMenuItem onSelect={() => void setStatus("archived")}>
                  <Archive /> Archive
                </DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
              <ConfirmDialog
                trigger={
                  <DropdownMenuItem variant="destructive" onSelect={(e) => e.preventDefault()}>
                    <Trash2 /> Delete
                  </DropdownMenuItem>
                }
                title={`Delete “${goal.name}”?`}
                description="This deletes the goal and its contribution history."
                onConfirm={async () => {
                  try {
                    await deleteGoal(getSupabase(), goal.id);
                    await refreshSavings();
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
            <span className="text-xl font-semibold tabular">{formatCurrency(goal.current_amount, currency)}</span>
            <span className="text-xs text-muted-foreground tabular">of {formatCurrency(goal.target_amount, currency)}</span>
          </div>
          <Progress value={pct} className="h-2 [&>div]:bg-(--goal-color)" style={{ ["--goal-color" as string]: goal.color }} aria-label={`${Math.round(pct)}% saved`} />
          <p className="text-xs text-muted-foreground">
            {remaining > 0
              ? `${formatCurrency(remaining, currency)} to go${perMonth ? ` · ~${formatCurrency(perMonth, currency, { compact: true })}/month` : ""}`
              : "Target reached"}
          </p>
        </div>

        {goal.status !== "archived" && (
          <Button variant="secondary" className="w-full" onClick={() => onContribute("deposit")}>
            <Plus /> Add money
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
