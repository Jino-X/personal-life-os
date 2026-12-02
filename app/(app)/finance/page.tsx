import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/shared/loading";
import { FinanceView } from "@/features/finance/components/finance-view";

export const metadata: Metadata = { title: "Finance" };

export default function FinancePage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <FinanceView />
    </Suspense>
  );
}
