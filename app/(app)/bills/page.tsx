import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/shared/loading";
import { BillsView } from "@/features/bills/components/bills-view";

export const metadata: Metadata = { title: "Bills & Reminders" };

export default function BillsPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <BillsView />
    </Suspense>
  );
}
