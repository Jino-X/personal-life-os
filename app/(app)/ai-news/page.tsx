import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/shared/loading";
import { AiNewsView } from "@/features/news/components/news-views";

export const metadata: Metadata = { title: "AI News" };

export default function AiNewsPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <AiNewsView />
    </Suspense>
  );
}
