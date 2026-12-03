import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/shared/loading";
import { DebtsView } from "@/features/debts/components/debts-view";

export const metadata: Metadata = { title: "Borrowed & Lent" };

export default function DebtsPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <DebtsView />
    </Suspense>
  );
}
