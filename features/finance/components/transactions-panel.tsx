"use client";

import { useDeferredValue, useState } from "react";
import { Loader2, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { ListSkeleton } from "@/components/shared/loading";
import { ErrorState } from "@/components/shared/states";
import { CategorySelect, PaymentMethodSelect } from "@/features/finance/components/finance-selects";
import { LedgerList } from "@/features/finance/components/ledger-list";
import { useLedger } from "@/features/finance/hooks";
import type { Period } from "@/features/finance/lib/period";
import { useQuickActions } from "@/stores/quick-actions-store";

export function TransactionsPanel({ period, currency }: { period: Period; currency: string }) {
  const [search, setSearch] = useState("");
  const [kind, setKind] = useState<"all" | "expense" | "income">("all");
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [paymentMethodId, setPaymentMethodId] = useState<string | null>(null);
  const deferredSearch = useDeferredValue(search);
  const open = useQuickActions((s) => s.open);

  const ledger = useLedger({
    from: period.from,
    to: period.to,
    kind,
    categoryId,
    paymentMethodId,
    search: deferredSearch,
  });
  const filtered = Boolean(search || kind !== "all" || categoryId || paymentMethodId);

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search merchant, description, notes…"
            className="pl-8"
            aria-label="Search transactions"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ToggleGroup
            type="single"
            variant="outline"
            value={kind}
            onValueChange={(v) => v && setKind(v as typeof kind)}
            aria-label="Transaction type"
          >
            <ToggleGroupItem value="all">All</ToggleGroupItem>
            <ToggleGroupItem value="expense">Expenses</ToggleGroupItem>
            <ToggleGroupItem value="income">Income</ToggleGroupItem>
          </ToggleGroup>
          <CategorySelect value={categoryId} onChange={setCategoryId} className="w-44" placeholder="All categories" />
          <PaymentMethodSelect value={paymentMethodId} onChange={setPaymentMethodId} className="w-40" />
          {filtered && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setSearch("");
                setKind("all");
                setCategoryId(null);
                setPaymentMethodId(null);
              }}
            >
              <X /> Clear
            </Button>
          )}
        </div>
      </div>

      {ledger.error && !ledger.data ? (
        <ErrorState error={ledger.error} onRetry={() => void ledger.mutate()} />
      ) : ledger.isLoading && !ledger.data ? (
        <ListSkeleton rows={8} />
      ) : (
        <>
          <p className="text-xs text-muted-foreground">
            {ledger.total} transaction{ledger.total === 1 ? "" : "s"}
            {filtered ? " match your filters" : " in this period"}
          </p>
          <LedgerList
            rows={ledger.rows}
            currency={currency}
            emptyAction={
              !filtered && (
                <Button size="sm" onClick={() => open({ type: "expense" })}>
                  Add expense
                </Button>
              )
            }
          />
          {ledger.hasMore && (
            <div className="flex justify-center">
              <Button variant="outline" onClick={() => void ledger.loadMore()} disabled={ledger.isValidating}>
                {ledger.isValidating && <Loader2 className="animate-spin" />} Load more
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
