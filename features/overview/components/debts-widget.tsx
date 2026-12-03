"use client";

import Link from "next/link";
import { ArrowRight, HandCoins } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ListSkeleton } from "@/components/shared/loading";
import { EmptyState, ErrorState } from "@/components/shared/states";
import { DebtDueBadge } from "@/features/debts/components/debt-due-badge";
import { useDebts } from "@/features/debts/hooks";
import { summarizeDebts } from "@/features/debts/lib/summary";
import { formatCurrency } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Dashboard: what you owe, what you're owed, and the records due soonest. */
export function DebtsWidget({ currency }: { currency: string }) {
  const debts = useDebts(false);
  const list = debts.data ?? [];
  const { borrowed, lent } = summarizeDebts(list);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm font-semibold">Borrowed &amp; lent</CardTitle>
        <CardAction>
          <Button variant="ghost" size="sm" asChild>
            <Link href="/debts">
              View all <ArrowRight />
            </Link>
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent>
        {debts.error && !debts.data ? (
          <ErrorState error={debts.error} onRetry={() => void debts.mutate()} />
        ) : debts.isLoading && !debts.data ? (
          <ListSkeleton rows={3} />
        ) : list.length === 0 ? (
          <EmptyState
            icon={HandCoins}
            title="Nothing borrowed or lent"
            description="Track money you owe and money owed to you."
            action={
              <Button size="sm" variant="outline" asChild>
                <Link href="/debts?action=new">Add a record</Link>
              </Button>
            }
            className="py-6"
          />
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-lg bg-destructive/8 px-3 py-2">
                <p className="text-xs text-muted-foreground">You owe</p>
                <p className="text-lg font-semibold tabular">{formatCurrency(borrowed.outstanding, currency)}</p>
              </div>
              <div className="rounded-lg bg-positive/8 px-3 py-2">
                <p className="text-xs text-muted-foreground">Owed to you</p>
                <p className="text-lg font-semibold tabular">{formatCurrency(lent.outstanding, currency)}</p>
              </div>
            </div>
            <ul className="divide-y divide-border">
              {list.slice(0, 4).map((debt) => (
                <li key={debt.id}>
                  <Link
                    href={`/debts?debt=${debt.id}`}
                    className="flex items-center gap-3 rounded-md py-2.5 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{debt.counterparty}</span>
                      <DebtDueBadge debt={debt} />
                    </span>
                    <span className={cn("text-sm font-semibold tabular", debt.direction === "lent" && "text-positive")}>
                      {debt.direction === "lent" ? "+" : ""}
                      {formatCurrency(debt.outstanding, debt.currency)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
