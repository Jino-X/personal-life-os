"use client";

import { useSearchParams } from "next/navigation";
import { Card, CardContent } from "@/components/ui/card";
import { PageHeader } from "@/components/shared/page-header";
import { AssistantPanel } from "@/features/assistant/components/assistant-panel";

export function AssistantPage() {
  const params = useSearchParams();
  return (
    <div>
      <PageHeader
        title="AI Assistant"
        description="Speak or type. Intent is detected on your device (WebLLM, or pattern matching without WebGPU). Changes always need your confirmation."
      />
      <Card>
        <CardContent>
          <AssistantPanel variant="page" autoListen={params.get("listen") === "1"} />
        </CardContent>
      </Card>
    </div>
  );
}
