"use client";

import { useState } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ChartCard } from "@/components/charts/chart-primitives";
import {
  BudgetUtilization,
  CategoryDonut,
  IncomeExpenseChart,
  SavingsTrendChart,
  SpendingComparisonChart,
} from "@/components/charts/finance-charts";
import { useBudgetStatus, useCategoryBreakdown, useMonthly } from "@/features/finance/hooks";
import { previousPeriod, type Period } from "@/features/finance/lib/period";
import { useSavingsTrend } from "@/features/savings/hooks";
import { formatCurrency, formatDate } from "@/lib/format";

export function ReportsPanel({ period, currency }: { period: Period; currency: string }) {
  const [months, setMonths] = useState(12);
  const monthly = useMonthly(months, period.to);
  const breakdown = useCategoryBreakdown(period.from, period.to, "expense");
  const incomeBreakdown = useCategoryBreakdown(period.from, period.to, "income");
  const prev = previousPeriod(period);
  const prevBreakdown = useCategoryBreakdown(prev.from, prev.to, "expense");
  const budgets = useBudgetStatus(period.to);
  const savings = useSavingsTrend(months);

  const monthlyRows = monthly.data ?? [];
  const yearIncome = monthlyRows.reduce((s, r) => s + r.income, 0);
  const yearExpenses = monthlyRows.reduce((s, r) => s + r.expenses, 0);
  const avgSpend = monthlyRows.length ? yearExpenses / monthlyRows.length : 0;

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <ChartCard
        className="lg:col-span-2"
        title="Monthly income vs expenses"
        description={`${formatCurrency(yearIncome, currency)} in · ${formatCurrency(yearExpenses, currency)} out · avg spend ${formatCurrency(avgSpend, currency, { compact: true })}/month`}
        loading={monthly.isLoading && !monthly.data}
        empty={monthlyRows.every((r) => r.income === 0 && r.expenses === 0)}
        action={
          <Select value={String(months)} onValueChange={(v) => setMonths(Number(v))}>
            <SelectTrigger size="sm" className="w-32" aria-label="Report range">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="6">6 months</SelectItem>
              <SelectItem value="12">12 months</SelectItem>
              <SelectItem value="24">24 months</SelectItem>
            </SelectContent>
          </Select>
        }
        height={280}
      >
        <IncomeExpenseChart data={monthlyRows} currency={currency} />
      </ChartCard>

      <ChartCard
        title="Expense categories"
        description={`${formatDate(period.from)} – ${formatDate(period.to)}`}
        loading={breakdown.isLoading && !breakdown.data}
        empty={!breakdown.data?.length}
      >
        <CategoryDonut data={breakdown.data ?? []} currency={currency} />
      </ChartCard>

      <ChartCard
        title="Spending vs previous period"
        description="Top categories compared with the same length of time before."
        loading={(breakdown.isLoading && !breakdown.data) || (prevBreakdown.isLoading && !prevBreakdown.data)}
        empty={!breakdown.data?.length && !prevBreakdown.data?.length}
      >
        <SpendingComparisonChart
          current={breakdown.data ?? []}
          previous={prevBreakdown.data ?? []}
          currency={currency}
          currentLabel="This period"
          previousLabel="Previous"
        />
      </ChartCard>

      <ChartCard
        title="Budget utilization"
        description="Spending against your active budgets."
        loading={budgets.isLoading && !budgets.data}
        empty={!budgets.data?.length}
        emptyLabel="No budgets yet — add one in the Budgets tab."
        height={Math.max(160, (budgets.data?.length ?? 1) * 64)}
      >
        <BudgetUtilization data={budgets.data ?? []} currency={currency} />
      </ChartCard>

      <ChartCard
        title="Savings trend"
        description="Total across your savings goals."
        loading={savings.isLoading && !savings.data}
        empty={!savings.data?.some((r) => r.cumulative !== 0)}
        emptyLabel="Add money to a savings goal to see your trend."
      >
        <SavingsTrendChart data={savings.data ?? []} currency={currency} />
      </ChartCard>

      <ChartCard
        className="lg:col-span-2"
        title="Income sources"
        loading={incomeBreakdown.isLoading && !incomeBreakdown.data}
        empty={!incomeBreakdown.data?.length}
        height={220}
      >
        <CategoryDonut data={incomeBreakdown.data ?? []} currency={currency} />
      </ChartCard>
    </div>
  );
}
