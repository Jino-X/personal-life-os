"use client";

import { Greeting } from "@/features/overview/components/greeting";
import { QuickActions } from "@/features/overview/components/quick-actions";
import {
  BudgetsWidget,
  CategoryBreakdownWidget,
  FinanceStats,
  MonthlyComparisonWidget,
  RecentTransactionsWidget,
} from "@/features/overview/components/finance-widgets";
import { UpcomingBillsWidget } from "@/features/overview/components/bills-widget";
import { DebtsWidget } from "@/features/overview/components/debts-widget";
import { TodayWidget } from "@/features/overview/components/today-widget";
import { RecentMaterialsWidget, RecentVaultWidget } from "@/features/overview/components/personal-widgets";
import { DailyWidgets } from "@/features/overview/components/daily-widgets";
import { useCurrency } from "@/hooks/use-profile";

/**
 * Personal dashboard. Every number comes from Supabase (RLS-scoped queries
 * and reporting functions) — nothing here is hard-coded.
 */
export function OverviewView() {
  const currency = useCurrency();
  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4">
        <Greeting />
        <QuickActions />
      </div>

      <FinanceStats currency={currency} />

      <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
        <TodayWidget />
        <UpcomingBillsWidget />
        <div className="lg:col-span-2 xl:col-span-1">
          <DebtsWidget currency={currency} />
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <MonthlyComparisonWidget currency={currency} />
        </div>
        <CategoryBreakdownWidget currency={currency} />
        <div className="lg:col-span-2">
          <RecentTransactionsWidget currency={currency} />
        </div>
        <BudgetsWidget currency={currency} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <RecentVaultWidget />
        <RecentMaterialsWidget />
      </div>

      <DailyWidgets />
    </div>
  );
}
