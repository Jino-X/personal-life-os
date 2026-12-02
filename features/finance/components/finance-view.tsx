"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowDownLeft, ArrowUpRight, Download, FileSpreadsheet, FileText, Loader2, Minus, Plus, Scale } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { useAuth } from "@/components/providers/auth-provider";
import { BudgetsPanel } from "@/features/finance/components/budgets-panel";
import { CategoriesPanel } from "@/features/finance/components/categories-panel";
import { ReportsPanel } from "@/features/finance/components/reports-panel";
import { TransactionsPanel } from "@/features/finance/components/transactions-panel";
import { useTotals } from "@/features/finance/hooks";
import { exportLedgerCsv, exportLedgerPdf } from "@/features/finance/lib/export";
import { PERIOD_LABELS, periodFor, type Period, type PeriodPreset } from "@/features/finance/lib/period";
import { useCurrency, useProfile } from "@/hooks/use-profile";
import { getSupabase } from "@/lib/supabase/client";
import { toErrorMessage } from "@/lib/errors";
import { formatCurrency, formatPercent } from "@/lib/format";
import { listLedgerForExport } from "@/services/finance";
import { useQuickActions } from "@/stores/quick-actions-store";

const TABS = ["transactions", "reports", "budgets", "categories"] as const;
type Tab = (typeof TABS)[number];

export function FinanceView() {
  const router = useRouter();
  const params = useSearchParams();
  const currency = useCurrency();
  const open = useQuickActions((s) => s.open);
  const [period, setPeriod] = useState<Period>(() => periodFor("this-month"));
  const tabParam = params.get("tab");
  const tab: Tab = TABS.includes(tabParam as Tab) ? (tabParam as Tab) : "transactions";
  const totals = useTotals(period.from, period.to);

  // Deep links from the dashboard, manifest shortcuts and the assistant.
  useEffect(() => {
    const action = params.get("action");
    if (action === "add-expense") open({ type: "expense" });
    if (action === "add-income") open({ type: "income" });
    if (action) router.replace("/finance", { scroll: false });
  }, [params, open, router]);

  const setTab = (value: string) => {
    const next = new URLSearchParams(params.toString());
    next.set("tab", value);
    router.replace(`/finance?${next.toString()}`, { scroll: false });
  };

  const income = totals.data?.income ?? 0;
  const expenses = totals.data?.expenses ?? 0;
  const net = income - expenses;
  const rate = income > 0 ? (net / income) * 100 : 0;

  return (
    <div>
      <PageHeader
        title="Finance"
        description="Income, expenses, budgets and reports."
        actions={
          <>
            <ExportMenu period={period} />
            <Button variant="outline" onClick={() => open({ type: "income" })}>
              <Plus /> Income
            </Button>
            <Button onClick={() => open({ type: "expense" })}>
              <Minus /> Expense
            </Button>
          </>
        }
      />

      <PeriodPicker period={period} onChange={setPeriod} />

      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Income" value={formatCurrency(income, currency)} icon={ArrowDownLeft} tone="positive" loading={totals.isLoading && !totals.data} />
        <StatCard label="Expenses" value={formatCurrency(expenses, currency)} icon={ArrowUpRight} tone="negative" loading={totals.isLoading && !totals.data} />
        <StatCard
          label="Net balance"
          value={formatCurrency(net, currency)}
          icon={Scale}
          tone={net >= 0 ? "primary" : "warning"}
          loading={totals.isLoading && !totals.data}
        />
        <StatCard
          label="Savings rate"
          value={formatPercent(rate)}
          hint={income > 0 ? "of income kept" : "Add income to calculate"}
          icon={ArrowDownLeft}
          tone="info"
          loading={totals.isLoading && !totals.data}
        />
      </div>

      <Tabs value={tab} onValueChange={setTab} className="mt-6">
        <TabsList className="w-full justify-start overflow-x-auto sm:w-auto">
          <TabsTrigger value="transactions">Transactions</TabsTrigger>
          <TabsTrigger value="reports">Reports</TabsTrigger>
          <TabsTrigger value="budgets">Budgets</TabsTrigger>
          <TabsTrigger value="categories">Categories</TabsTrigger>
        </TabsList>
        <TabsContent value="transactions" className="mt-4">
          <TransactionsPanel period={period} currency={currency} />
        </TabsContent>
        <TabsContent value="reports" className="mt-4">
          <ReportsPanel period={period} currency={currency} />
        </TabsContent>
        <TabsContent value="budgets" className="mt-4">
          <BudgetsPanel currency={currency} on={period.to} />
        </TabsContent>
        <TabsContent value="categories" className="mt-4">
          <CategoriesPanel />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function PeriodPicker({ period, onChange }: { period: Period; onChange: (p: Period) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Select value={period.preset} onValueChange={(v) => onChange(v === "custom" ? { ...period, preset: "custom" } : periodFor(v as PeriodPreset))}>
        <SelectTrigger className="w-44" aria-label="Period">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {(Object.keys(PERIOD_LABELS) as PeriodPreset[]).map((p) => (
            <SelectItem key={p} value={p}>
              {PERIOD_LABELS[p]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {period.preset === "custom" && (
        <div className="flex items-center gap-2">
          <Input
            type="date"
            aria-label="From date"
            value={period.from}
            max={period.to}
            onChange={(e) => e.target.value && onChange({ ...period, from: e.target.value })}
            className="w-40"
          />
          <span className="text-muted-foreground">–</span>
          <Input
            type="date"
            aria-label="To date"
            value={period.to}
            min={period.from}
            onChange={(e) => e.target.value && onChange({ ...period, to: e.target.value })}
            className="w-40"
          />
        </div>
      )}
    </div>
  );
}

function ExportMenu({ period }: { period: Period }) {
  const currency = useCurrency();
  const { profile } = useProfile();
  const { user } = useAuth();
  const [busy, setBusy] = useState(false);

  const run = async (format: "csv" | "pdf") => {
    setBusy(true);
    try {
      const rows = await listLedgerForExport(getSupabase(), { from: period.from, to: period.to });
      if (!rows.length) {
        toast.info("No transactions in this period to export.");
        return;
      }
      if (format === "csv") exportLedgerCsv(rows, period);
      else await exportLedgerPdf(rows, period, currency, profile?.full_name || user?.email || "");
      toast.success(`Exported ${rows.length} transactions`);
    } catch (error) {
      toast.error(toErrorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" disabled={busy}>
          {busy ? <Loader2 className="animate-spin" /> : <Download />} Export
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={() => void run("csv")}>
          <FileSpreadsheet /> CSV (spreadsheet)
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => void run("pdf")}>
          <FileText /> PDF statement
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
