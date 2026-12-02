import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/shared/loading";
import { AssistantPage } from "@/features/assistant/components/assistant-page";

export const metadata: Metadata = { title: "AI Assistant" };

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <AssistantPage />
    </Suspense>
  );
}
