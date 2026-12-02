import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/shared/loading";
import { LibraryView } from "@/features/library/components/library-view";

export const metadata: Metadata = { title: "Knowledge Library" };

export default function LibraryPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <LibraryView />
    </Suspense>
  );
}
