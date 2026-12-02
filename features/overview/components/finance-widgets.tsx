"use client";

import Link from "next/link";
import { ArrowDownLeft, ArrowRight, ArrowUpRight, PiggyBank, Scale } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ChartCard } from "@/components/charts/chart-primitives";
import { BudgetUtilization, CategoryDonut, IncomeExpenseChart } from "@/components/charts/finance-charts";
import { ListSkeleton } from "@/components/shared/loading";
import { StatCard } from "@/components/shared/stat-card";
import { ErrorState } from "@/components/shared/states";
import { LedgerList } from "@/features/finance/components/ledger-list";
import { FINANCE_KEY, useBudgetStatus, useCategoryBreakdown, useMonthly, useTotals } from "@/features/finance/hooks";
import { periodFor } from "@/features/finance/lib/period";
import { useTotalSaved } from "@/features/savings/hooks";
import { useData } from "@/hooks/use-data";
import { getSupabase } from "@/lib/supabase/client";
import { formatCurrency, formatPercent } from "@/lib/format";
import { listLedger } from "@/services/finance";

export function FinanceStats({ currency }: { currency: string }) {
  const month = periodFor("this-month");
  const totals = useTotals(month.from, month.to);
  const savings = useTotalSaved();
  const income = totals.data?.income ?? 0;
  const expenses = totals.data?.expenses ?? 0;
  const remaining = income - expenses;
  const rate = income > 0 ? (remaining / income) * 100 : 0;
  const loading = totals.isLoading && !totals.data;

  return (
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      <StatCard label="Income this month" value={formatCurrency(income, currency)} icon={ArrowDownLeft} tone="positive" loading={loading} />
      <StatCard label="Expenses this month" value={formatCurrency(expenses, currency)} icon={ArrowUpRight} tone="negative" loading={loading} />
      <StatCard
        label="Remaining balance"
        value={formatCurrency(remaining, currency)}
        hint={income > 0 ? `${formatPercent(rate)} savings rate` : "Add income to see your savings rate"}
        icon={Scale}
        tone={remaining >= 0 ? "primary" : "warning"}
        loading={loading}
      />
      <StatCard
        label="Total savings"
        value={formatCurrency(savings.data?.saved ?? 0, currency)}
        hint={
          savings.data?.target
            ? `${formatPercent(((savings.data.saved ?? 0) / savings.data.target) * 100)} of goals`
            : "Across savings goals"
        }
        icon={PiggyBank}
        tone="info"
        loading={savings.isLoading && !savings.data}
      />
    </div>
  );
}

export function MonthlyComparisonWidget({ currency }: { currency: string }) {
  const monthly = useMonthly(6);
  return (
    <ChartCard
      title="Income vs expenses"
      description="Last 6 months"
      loading={monthly.isLoading && !monthly.data}
      empty={!monthly.data?.some((r) => r.income || r.expenses)}
      emptyLabel="Your monthly comparison appears after your first transactions."
      height={340}
      action={
        <Button variant="ghost" size="sm" asChild>
          <Link href="/finance?tab=reports">
            Reports <ArrowRight />
          </Link>
        </Button>
      }
    >
      <IncomeExpenseChart data={monthly.data ?? []} currency={currency} />
    </ChartCard>
  );
}

export function CategoryBreakdownWidget({ currency }: { currency: string }) {
  const month = periodFor("this-month");
  const breakdown = useCategoryBreakdown(month.from, month.to);
  return (
    <ChartCard
      title="Spending by category"
      description="This month"
      loading={breakdown.isLoading && !breakdown.data}
      empty={!breakdown.data?.length}
      emptyLabel="No expenses this month yet."
      height={340}
    >
      <CategoryDonut data={breakdown.data ?? []} currency={currency} limit={5} stacked />
    </ChartCard>
  );
}

export function RecentTransactionsWidget({ currency }: { currency: string }) {
  const recent = useData([FINANCE_KEY, "recent"], () => listLedger(getSupabase(), {}, 0, 6));
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm font-semibold">Recent transactions</CardTitle>
        <CardAction>
          <Button variant="ghost" size="sm" asChild>
            <Link href="/finance">
              View all <ArrowRight />
            </Link>
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent>
        {recent.error && !recent.data ? (
          <ErrorState error={recent.error} onRetry={() => void recent.mutate()} />
        ) : recent.isLoading && !recent.data ? (
          <ListSkeleton rows={4} />
        ) : (
          <LedgerList rows={recent.data?.rows ?? []} currency={currency} compact />
        )}
      </CardContent>
    </Card>
  );
}

export function BudgetsWidget({ currency }: { currency: string }) {
  const status = useBudgetStatus();
  return (
    <ChartCard
      title="Budgets"
      description="This period"
      loading={status.isLoading && !status.data}
      empty={!status.data?.length}
      emptyLabel="No budgets yet."
      height={Math.max(140, Math.min(status.data?.length ?? 1, 4) * 64)}
      action={
        <Button variant="ghost" size="sm" asChild>
          <Link href="/finance?tab=budgets">
            Manage <ArrowRight />
          </Link>
        </Button>
      }
    >
      <BudgetUtilization data={(status.data ?? []).slice(0, 4)} currency={currency} />
    </ChartCard>
  );
}
