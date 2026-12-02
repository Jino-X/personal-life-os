import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/shared/loading";
import { BibleView } from "@/features/bible/components/bible-view";

export const metadata: Metadata = { title: "Bible & Journal" };

export default function BiblePage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <BibleView />
    </Suspense>
  );
}
