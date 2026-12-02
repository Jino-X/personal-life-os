"use client";

import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AiModelStatus } from "@/components/shared/ai-model-status";
import { PreferenceRow } from "@/features/settings/components/preferences-section";
import { useSettings } from "@/hooks/use-profile";
import { AI_MODELS } from "@/lib/ai/webllm";
import { isRealtimeAvailable } from "@/lib/assistant/livekit";
import { useAiStore } from "@/stores/ai-store";
import { useAssistantStore } from "@/stores/assistant-store";

export function AssistantSection() {
  const { save } = useSettings();
  const modelId = useAiStore((s) => s.modelId);
  const setModel = useAiStore((s) => s.setModel);
  const unload = useAiStore((s) => s.unload);
  const status = useAiStore((s) => s.status);
  const voiceLang = useAssistantStore((s) => s.voiceLang);
  const setVoiceLang = useAssistantStore((s) => s.setVoiceLang);

  return (
    <Card id="assistant">
      <CardHeader>
        <CardTitle>AI assistant &amp; on-device AI</CardTitle>
        <CardDescription>
          Bill extraction, summaries and voice commands run locally with WebLLM (WebGPU). Without WebGPU, pattern matching and
          manual entry are used.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <AiModelStatus />
        <div className="divide-y divide-border">
          <PreferenceRow label="Model" description="Smaller models load faster; larger ones understand more.">
            <Select
              value={modelId}
              onValueChange={(v) => {
                setModel(v);
                void save({ assistant_model: v }).catch(() => undefined);
                toast.success("Model selected — it loads the next time AI is used.");
              }}
            >
              <SelectTrigger className="w-60" aria-label="AI model">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {AI_MODELS.map((m) => (
                  <SelectItem key={m.id} value={m.id}>
                    {m.label} — {m.note}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </PreferenceRow>
          <PreferenceRow label="Voice language" description="Speech recognition language for the microphone.">
            <Select value={voiceLang} onValueChange={(v) => setVoiceLang(v as typeof voiceLang)}>
              <SelectTrigger className="w-44" aria-label="Voice language">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="en-IN">English (India)</SelectItem>
                <SelectItem value="en-US">English (US)</SelectItem>
                <SelectItem value="ta-IN">தமிழ் (Tamil)</SelectItem>
              </SelectContent>
            </Select>
          </PreferenceRow>
          <PreferenceRow label="Free GPU memory" description="Unload the model until it's needed again.">
            <Button variant="outline" onClick={() => void unload()} disabled={status !== "ready"}>
              Unload model
            </Button>
          </PreferenceRow>
          <PreferenceRow
            label="Realtime voice (LiveKit)"
            description={isRealtimeAvailable() ? "Configured — use the Realtime voice toggle in the assistant." : "Not configured (set NEXT_PUBLIC_LIVEKIT_URL and the livekit-token secrets)."}
          >
            <span className="text-xs text-muted-foreground">{isRealtimeAvailable() ? "Available" : "Off"}</span>
          </PreferenceRow>
        </div>
      </CardContent>
    </Card>
  );
}
