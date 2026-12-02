"use client";

import { MoreHorizontal, Pencil, Trash2, WalletCards } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Badge } from "@/components/ui/badge";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EmptyState } from "@/components/shared/states";
import { CategoryDot } from "@/features/finance/components/finance-selects";
import { refreshFinance } from "@/features/finance/hooks";
import { getSupabase } from "@/lib/supabase/client";
import { toErrorMessage } from "@/lib/errors";
import { formatCurrency, formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { deleteExpense, deleteIncome } from "@/services/finance";
import { useQuickActions } from "@/stores/quick-actions-store";
import type { LedgerRow } from "@/types/database";

function groupByDate(rows: LedgerRow[]) {
  const groups = new Map<string, LedgerRow[]>();
  for (const row of rows) {
    const list = groups.get(row.occurred_on) ?? [];
    list.push(row);
    groups.set(row.occurred_on, list);
  }
  return Array.from(groups.entries());
}

export function LedgerList({
  rows,
  currency,
  compact = false,
  emptyAction,
}: {
  rows: LedgerRow[];
  currency: string;
  compact?: boolean;
  emptyAction?: React.ReactNode;
}) {
  if (rows.length === 0) {
    return (
      <EmptyState
        icon={WalletCards}
        title="No transactions found"
        description="Add an expense or income, upload a bill, or tell the voice assistant what you spent."
        action={emptyAction}
      />
    );
  }

  if (compact) {
    return (
      <ul className="divide-y divide-border">
        {rows.map((row) => (
          <LedgerItem key={`${row.kind}-${row.id}`} row={row} currency={currency} showDate />
        ))}
      </ul>
    );
  }

  return (
    <div className="space-y-5">
      {groupByDate(rows).map(([date, items]) => {
        const net = items.reduce((sum, r) => sum + (r.kind === "income" ? r.amount : -r.amount), 0);
        return (
          <section key={date} aria-label={formatDate(date)}>
            <div className="mb-1 flex items-center justify-between px-1 text-xs text-muted-foreground">
              <span className="font-medium">{formatDate(date, { weekday: "short", day: "numeric", month: "short", year: "numeric" })}</span>
              <span className="tabular">{formatCurrency(net, currency, { signed: true })}</span>
            </div>
            <ul className="divide-y divide-border rounded-xl border border-border bg-card">
              {items.map((row) => (
                <LedgerItem key={`${row.kind}-${row.id}`} row={row} currency={currency} />
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

function LedgerItem({ row, currency, showDate }: { row: LedgerRow; currency: string; showDate?: boolean }) {
  const open = useQuickActions((s) => s.open);
  const isIncome = row.kind === "income";
  const edit = () => open({ type: isIncome ? "income" : "expense", editId: row.id });

  const remove = async () => {
    try {
      if (isIncome) await deleteIncome(getSupabase(), row.id);
      else await deleteExpense(getSupabase(), row.id);
      toast.success(`${isIncome ? "Income" : "Expense"} deleted`);
      await refreshFinance();
    } catch (error) {
      toast.error(toErrorMessage(error));
    }
  };

  return (
    <li className="group flex items-center gap-3 px-3 py-2.5">
      <button
        type="button"
        onClick={edit}
        className="flex min-w-0 flex-1 items-center gap-3 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50 rounded-md"
      >
        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted">
          <CategoryDot color={row.category_color} icon={row.category_icon} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">{row.title}</span>
          <span className="flex items-center gap-1.5 truncate text-xs text-muted-foreground">
            {showDate && <span>{formatDate(row.occurred_on, { day: "numeric", month: "short" })} ·</span>}
            <span className="truncate">{row.category_name ?? "Uncategorised"}</span>
            {row.payment_method_name && <span className="hidden sm:inline">· {row.payment_method_name}</span>}
            {row.origin !== "manual" && (
              <Badge variant="outline" className="h-4 px-1 text-[10px] capitalize">
                {row.origin}
              </Badge>
            )}
          </span>
        </span>
        <span className={cn("shrink-0 text-sm font-semibold tabular", isIncome ? "text-positive" : "text-foreground")}>
          {isIncome ? "+" : "−"}
          {formatCurrency(row.amount, row.currency || currency)}
        </span>
      </button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${row.title}`}>
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={edit}>
            <Pencil /> Edit
          </DropdownMenuItem>
          <ConfirmDialog
            trigger={
              <DropdownMenuItem variant="destructive" onSelect={(e) => e.preventDefault()}>
                <Trash2 /> Delete
              </DropdownMenuItem>
            }
            title={`Delete this ${isIncome ? "income" : "expense"}?`}
            description={`${row.title} · ${formatCurrency(row.amount, currency)} on ${formatDate(row.occurred_on)}`}
            onConfirm={remove}
          />
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );
}
