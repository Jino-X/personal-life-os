"use client";

import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Progress } from "@/components/ui/progress";
import {
  AXIS_PROPS,
  CHART_COLORS,
  ChartTooltip,
  LegendDot,
  type TooltipEntry,
} from "@/components/charts/chart-primitives";
import { formatCurrency, formatPercent, monthLabel } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { BudgetStatusRow, CategoryBreakdownRow, MonthlyFinanceRow, SavingsTrendRow } from "@/types/database";

const compact = (currency: string) => (v: number) => formatCurrency(v, currency, { compact: true });

export function IncomeExpenseChart({ data, currency }: { data: MonthlyFinanceRow[]; currency: string }) {
  const fmt = (v: number) => formatCurrency(v, currency);
  return (
    <div className="flex h-full flex-col gap-2">
      <div className="flex gap-4">
        <LegendDot color={CHART_COLORS.income} label="Income" />
        <LegendDot color={CHART_COLORS.expenses} label="Expenses" />
      </div>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} barGap={2} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--border)" />
          <XAxis dataKey="month" tickFormatter={(v: string) => monthLabel(v)} {...AXIS_PROPS} />
          <YAxis tickFormatter={compact(currency)} width={56} {...AXIS_PROPS} />
          <Tooltip
            cursor={{ fill: "var(--muted)", opacity: 0.4 }}
            content={({ active, payload, label }) => (
              <ChartTooltip
                active={active}
                payload={payload as readonly TooltipEntry[]}
                label={label as string}
                format={fmt}
                labelFormat={(l) => monthLabel(l)}
              />
            )}
          />
          <Bar dataKey="income" name="Income" fill={CHART_COLORS.income} radius={[4, 4, 0, 0]} maxBarSize={28} />
          <Bar dataKey="expenses" name="Expenses" fill={CHART_COLORS.expenses} radius={[4, 4, 0, 0]} maxBarSize={28} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function CategoryDonut({
  data,
  currency,
  limit = 6,
  stacked = false,
}: {
  data: CategoryBreakdownRow[];
  currency: string;
  limit?: number;
  /** Donut above the legend — for narrow cards. */
  stacked?: boolean;
}) {
  const total = data.reduce((sum, row) => sum + row.total, 0);
  const top = data.slice(0, limit);
  const rest = data.slice(limit).reduce((sum, row) => sum + row.total, 0);
  const slices = [
    ...top.map((row) => ({ name: row.name, value: row.total, fill: row.color })),
    ...(rest > 0 ? [{ name: "Other", value: rest, fill: "#64748b" }] : []),
  ];

  return (
    <div className={cn("grid h-full grid-cols-1 items-center gap-4", !stacked && "sm:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]")}>
      <div className={cn("relative h-44", !stacked && "sm:h-full")}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={slices}
              dataKey="value"
              nameKey="name"
              innerRadius="62%"
              outerRadius="92%"
              paddingAngle={2}
              stroke="var(--card)"
              strokeWidth={2}
              isAnimationActive={false}
            />
            <Tooltip
              content={({ active, payload }) => (
                <ChartTooltip
                  active={active}
                  payload={(payload as readonly TooltipEntry[] | undefined)?.map((p) => ({
                    ...p,
                    color: (p as { payload?: { fill?: string } }).payload?.fill,
                  }))}
                  format={(v) => formatCurrency(v, currency)}
                />
              )}
            />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-[11px] text-muted-foreground">Total</span>
          <span className="text-sm font-semibold tabular">{formatCurrency(total, currency, { compact: true })}</span>
        </div>
      </div>
      <ul className="space-y-2 text-sm">
        {slices.map((slice) => (
          <li key={slice.name} className="flex items-center gap-2">
            <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: slice.fill }} />
            <span className="min-w-0 flex-1 truncate">{slice.name}</span>
            <span className="text-xs text-muted-foreground tabular">
              {formatPercent(total ? (slice.value / total) * 100 : 0)}
            </span>
            <span className="w-20 text-right font-medium tabular">{formatCurrency(slice.value, currency, { compact: true })}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function SpendingComparisonChart({
  current,
  previous,
  currency,
  currentLabel,
  previousLabel,
}: {
  current: CategoryBreakdownRow[];
  previous: CategoryBreakdownRow[];
  currency: string;
  currentLabel: string;
  previousLabel: string;
}) {
  const names = Array.from(new Set([...current, ...previous].map((r) => r.name)));
  const data = names
    .map((name) => ({
      name,
      current: current.find((r) => r.name === name)?.total ?? 0,
      previous: previous.find((r) => r.name === name)?.total ?? 0,
    }))
    .sort((a, b) => b.current + b.previous - (a.current + a.previous))
    .slice(0, 7);
  const fmt = (v: number) => formatCurrency(v, currency);

  return (
    <div className="flex h-full flex-col gap-2">
      <div className="flex gap-4">
        <LegendDot color={CHART_COLORS.previous} label={previousLabel} />
        <LegendDot color={CHART_COLORS.current} label={currentLabel} />
      </div>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" barGap={2} margin={{ top: 0, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid horizontal={false} stroke="var(--border)" />
          <XAxis type="number" tickFormatter={compact(currency)} {...AXIS_PROPS} />
          <YAxis type="category" dataKey="name" width={96} {...AXIS_PROPS} />
          <Tooltip
            cursor={{ fill: "var(--muted)", opacity: 0.4 }}
            content={({ active, payload, label }) => (
              <ChartTooltip active={active} payload={payload as readonly TooltipEntry[]} label={label as string} format={fmt} />
            )}
          />
          <Bar dataKey="previous" name={previousLabel} fill={CHART_COLORS.previous} radius={[0, 4, 4, 0]} maxBarSize={12} />
          <Bar dataKey="current" name={currentLabel} fill={CHART_COLORS.current} radius={[0, 4, 4, 0]} maxBarSize={12} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function SavingsTrendChart({ data, currency }: { data: SavingsTrendRow[]; currency: string }) {
  const fmt = (v: number) => formatCurrency(v, currency);
  return (
    <ResponsiveContainer width="100%" height="100%">
      <AreaChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: 0 }}>
        <defs>
          <linearGradient id="savings-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={CHART_COLORS.savings} stopOpacity={0.35} />
            <stop offset="100%" stopColor={CHART_COLORS.savings} stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} stroke="var(--border)" />
        <XAxis dataKey="month" tickFormatter={(v: string) => monthLabel(v)} {...AXIS_PROPS} />
        <YAxis tickFormatter={compact(currency)} width={56} {...AXIS_PROPS} />
        <Tooltip
          content={({ active, payload, label }) => (
            <ChartTooltip
              active={active}
              payload={payload as readonly TooltipEntry[]}
              label={label as string}
              format={fmt}
              labelFormat={(l) => monthLabel(l)}
            />
          )}
        />
        <Area
          type="monotone"
          dataKey="cumulative"
          name="Total saved"
          stroke={CHART_COLORS.savings}
          strokeWidth={2}
          fill="url(#savings-fill)"
        />
        <Area type="monotone" dataKey="contributed" name="Added that month" stroke={CHART_COLORS.income} strokeWidth={1.5} fill="none" strokeDasharray="4 4" />
      </AreaChart>
    </ResponsiveContainer>
  );
}

export function BudgetUtilization({ data, currency }: { data: BudgetStatusRow[]; currency: string }) {
  return (
    <ul className="space-y-4">
      {data.map((row) => {
        const pct = row.amount > 0 ? (row.spent / row.amount) * 100 : 0;
        const over = pct >= 100;
        const warn = !over && pct >= row.alert_threshold;
        return (
          <li key={row.budget_id} className="space-y-1.5">
            <div className="flex items-center justify-between gap-3 text-sm">
              <span className="flex min-w-0 items-center gap-2">
                <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: row.color }} />
                <span className="truncate font-medium">{row.name}</span>
                <span className="text-xs text-muted-foreground">{row.period === "monthly" ? "this month" : "this year"}</span>
              </span>
              <span className={cn("shrink-0 text-xs tabular", over ? "text-destructive" : warn ? "text-warning" : "text-muted-foreground")}>
                {formatCurrency(row.spent, currency, { compact: true })} / {formatCurrency(row.amount, currency, { compact: true })}
              </span>
            </div>
            <Progress
              value={Math.min(pct, 100)}
              aria-label={`${row.name} budget ${Math.round(pct)}% used`}
              className={cn(
                "h-2",
                over ? "[&>div]:bg-destructive" : warn ? "[&>div]:bg-warning" : "[&>div]:bg-primary",
              )}
            />
            <p className="text-xs text-muted-foreground">
              {over
                ? `Over budget by ${formatCurrency(row.spent - row.amount, currency)}`
                : `${formatCurrency(row.amount - row.spent, currency)} left · ${Math.round(pct)}% used`}
            </p>
          </li>
        );
      })}
    </ul>
  );
}
