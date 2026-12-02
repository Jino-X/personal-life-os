"use client";

import { useEffect, useState } from "react";
import { BellRing, Loader2, Send, Smartphone } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { useUserId } from "@/components/providers/auth-provider";
import { PreferenceRow } from "@/features/settings/components/preferences-section";
import { useSettings } from "@/hooks/use-profile";
import { functionsUrl } from "@/lib/env";
import { getSupabase } from "@/lib/supabase/client";
import { toErrorMessage } from "@/lib/errors";
import { basicPushState, isPushConfigured, pushState, subscribe, unsubscribe, type PushState } from "@/lib/push/onesignal";

export function NotificationsSection() {
  const userId = useUserId();
  const { settings, save } = useSettings();
  const [state, setState] = useState<PushState>(() => basicPushState());
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false);

  useEffect(() => {
    if (settings?.push_enabled && isPushConfigured()) void pushState().then(setState);
  }, [settings?.push_enabled]);

  const togglePush = async (enabled: boolean) => {
    if (!userId) return;
    setBusy(true);
    try {
      if (enabled) {
        if (isPushConfigured()) setState(await subscribe(userId));
        await save({ push_enabled: true });
        toast.success(isPushConfigured() ? "Push notifications enabled" : "Reminders enabled (in-app)");
      } else {
        if (isPushConfigured()) await unsubscribe().catch(() => undefined);
        await save({ push_enabled: false });
        toast.success("Push notifications turned off");
      }
    } catch (error) {
      toast.error(toErrorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const sendTest = async () => {
    setTesting(true);
    try {
      const { data } = await getSupabase().auth.getSession();
      const response = await fetch(functionsUrl("push-test"), {
        method: "POST",
        headers: { Authorization: `Bearer ${data.session?.access_token ?? ""}`, "Content-Type": "application/json" },
      });
      const body = (await response.json().catch(() => ({}))) as { ok?: boolean; result?: string; error?: string };
      if (!response.ok) throw new Error(body.error ?? `Test failed (${response.status})`);
      if (body.ok) toast.success("Test notification sent — check this device.");
      else toast.info(body.result === "not_subscribed" ? "This device isn't subscribed yet. Enable push first." : "Saved to your notification center (push not configured).");
    } catch (error) {
      toast.error(toErrorMessage(error));
    } finally {
      setTesting(false);
    }
  };

  const updateTime = async (field: "bill_reminder_time" | "bible_reminder_time", value: string) => {
    if (!/^\d{2}:\d{2}/.test(value)) return;
    try {
      await save({ [field]: value });
      toast.success("Reminder time saved");
    } catch (error) {
      toast.error(toErrorMessage(error));
    }
  };

  return (
    <Card id="notifications">
      <CardHeader>
        <CardTitle>Notifications</CardTitle>
        <CardDescription>Web push for bill reminders, custom reminders and daily Bible reading.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {!isPushConfigured() && (
          <Alert>
            <BellRing />
            <AlertDescription>
              Push isn&apos;t configured for this deployment (set <code>NEXT_PUBLIC_ONESIGNAL_APP_ID</code>). Reminders still
              appear in the notification center.
            </AlertDescription>
          </Alert>
        )}
        {state.needsInstall && (
          <Alert>
            <Smartphone />
            <AlertDescription>
              On iPhone and iPad, web push works after installing the app: Share → Add to Home Screen, then open Life OS from
              the home screen and enable notifications here.
            </AlertDescription>
          </Alert>
        )}
        {!settings ? (
          <Skeleton className="h-32" />
        ) : (
          <div className="divide-y divide-border">
            <PreferenceRow
              label="Push notifications"
              description={
                state.permission === "denied"
                  ? "Blocked in browser settings — allow notifications for this site to enable."
                  : "Get reminders on this device even when the app is closed."
              }
            >
              <div className="flex items-center gap-2">
                {settings.push_enabled && state.subscribed && <Badge className="bg-positive/15 text-positive">This device</Badge>}
                {busy && <Loader2 className="size-4 animate-spin" />}
                <Switch
                  checked={settings.push_enabled}
                  disabled={busy || state.permission === "denied"}
                  onCheckedChange={(v) => void togglePush(v)}
                  aria-label="Push notifications"
                />
              </div>
            </PreferenceRow>
            <PreferenceRow label="Default bill reminder time" description="Used when a bill has no specific reminder time.">
              <Input
                type="time"
                className="w-32"
                defaultValue={settings.bill_reminder_time.slice(0, 5)}
                onBlur={(e) => e.target.value !== settings.bill_reminder_time.slice(0, 5) && void updateTime("bill_reminder_time", e.target.value)}
                aria-label="Default bill reminder time"
              />
            </PreferenceRow>
            <PreferenceRow label="Daily Bible reminder" description="A gentle nudge for your daily reading (in your Bible language).">
              <div className="flex items-center gap-2">
                <Input
                  type="time"
                  className="w-32"
                  defaultValue={settings.bible_reminder_time.slice(0, 5)}
                  onBlur={(e) => e.target.value !== settings.bible_reminder_time.slice(0, 5) && void updateTime("bible_reminder_time", e.target.value)}
                  aria-label="Bible reminder time"
                />
                <Switch
                  checked={settings.bible_reminder_enabled}
                  onCheckedChange={(v) => void save({ bible_reminder_enabled: v }).catch((e) => toast.error(toErrorMessage(e)))}
                  aria-label="Daily Bible reminder"
                />
              </div>
            </PreferenceRow>
            <PreferenceRow label="Test" description="Send a test notification to your devices.">
              <Button variant="outline" onClick={() => void sendTest()} disabled={testing}>
                {testing ? <Loader2 className="animate-spin" /> : <Send />} Send test
              </Button>
            </PreferenceRow>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
