import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/shared/loading";
import { DailyNewsView } from "@/features/news/components/news-views";

export const metadata: Metadata = { title: "Daily News" };

export default function NewsPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <DailyNewsView />
    </Suspense>
  );
}
