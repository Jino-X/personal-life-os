"use client";

import Link from "next/link";
import { ArrowRight, Receipt } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ListSkeleton } from "@/components/shared/loading";
import { EmptyState, ErrorState } from "@/components/shared/states";
import { billAmountLabel } from "@/features/bills/components/bill-dialogs";
import { DueBadge } from "@/features/bills/components/bills-view";
import { useUpcomingBills } from "@/features/bills/hooks";

export function UpcomingBillsWidget() {
  const bills = useUpcomingBills(5);
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm font-semibold">Upcoming bills</CardTitle>
        <CardAction>
          <Button variant="ghost" size="sm" asChild>
            <Link href="/bills">
              All bills <ArrowRight />
            </Link>
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent>
        {bills.error && !bills.data ? (
          <ErrorState error={bills.error} onRetry={() => void bills.mutate()} />
        ) : bills.isLoading && !bills.data ? (
          <ListSkeleton rows={3} />
        ) : !bills.data?.length ? (
          <EmptyState icon={Receipt} title="No upcoming bills" description="Unpaid bills with a due date show up here." className="py-6" />
        ) : (
          <ul className="divide-y divide-border">
            {bills.data.map((bill) => (
              <li key={bill.id}>
                <Link href={`/bills?bill=${bill.id}`} className="flex items-center gap-3 py-2.5 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 rounded-md">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{bill.title}</span>
                    <DueBadge bill={bill} />
                  </span>
                  <span className="text-sm font-semibold tabular">{billAmountLabel(bill)}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
