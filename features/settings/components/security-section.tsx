"use client";

import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Download, Loader2, LogOut, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Field, fieldA11y } from "@/components/shared/field";
import { useAuth } from "@/components/providers/auth-provider";
import { PreferenceRow } from "@/features/settings/components/preferences-section";
import { getSupabase } from "@/lib/supabase/client";
import { clearLocalData } from "@/lib/idb";
import { toErrorMessage } from "@/lib/errors";
import { changePasswordSchema, type ChangePasswordInput } from "@/schemas/settings";
import { usePwaStore } from "@/stores/pwa-store";

export function SecuritySection() {
  const { signOut } = useAuth();
  const form = useForm<ChangePasswordInput>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: { password: "", confirmPassword: "" },
  });
  const { errors, isSubmitting } = form.formState;

  const onSubmit = form.handleSubmit(async ({ password }) => {
    const { error } = await getSupabase().auth.updateUser({ password });
    if (error) toast.error(toErrorMessage(error));
    else {
      toast.success("Password changed");
      form.reset();
    }
  });

  const signOutEverywhere = async () => {
    const { error } = await getSupabase().auth.signOut({ scope: "global" });
    if (error) toast.error(toErrorMessage(error));
    await signOut();
  };

  return (
    <Card id="security">
      <CardHeader>
        <CardTitle>Security</CardTitle>
        <CardDescription>Password and active sessions.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <form onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end" noValidate>
          <Field id="new-password" label="New password" error={errors.password?.message}>
            <Input type="password" autoComplete="new-password" {...fieldA11y("new-password", errors.password?.message)} {...form.register("password")} />
          </Field>
          <Field id="confirm-new-password" label="Confirm" error={errors.confirmPassword?.message}>
            <Input
              type="password"
              autoComplete="new-password"
              {...fieldA11y("confirm-new-password", errors.confirmPassword?.message)}
              {...form.register("confirmPassword")}
            />
          </Field>
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting && <Loader2 className="animate-spin" />} Change password
          </Button>
        </form>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => void signOut()}>
            <LogOut /> Sign out
          </Button>
          <ConfirmDialog
            trigger={
              <Button variant="outline">
                <LogOut /> Sign out of all devices
              </Button>
            }
            title="Sign out everywhere?"
            description="Every device signed in to this account will need to sign in again."
            confirmLabel="Sign out everywhere"
            onConfirm={signOutEverywhere}
          />
        </div>
      </CardContent>
    </Card>
  );
}

export function DeviceSection() {
  const installEvent = usePwaStore((s) => s.installEvent);
  const installed = usePwaStore((s) => s.installed);

  return (
    <Card id="device">
      <CardHeader>
        <CardTitle>This device</CardTitle>
        <CardDescription>Install the app and manage data stored on this device.</CardDescription>
      </CardHeader>
      <CardContent className="divide-y divide-border">
        <PreferenceRow
          label="Install app"
          description={
            installed
              ? "Installed — Life OS runs in its own window."
              : "Android/desktop: use Install. iPhone/iPad: Share → Add to Home Screen."
          }
        >
          <Button
            variant="outline"
            disabled={installed || !installEvent}
            onClick={() => void installEvent?.prompt()}
          >
            <Download /> Install
          </Button>
        </PreferenceRow>
        <PreferenceRow
          label="Offline data"
          description="Cached screens and unsynced offline changes stored on this device."
        >
          <ConfirmDialog
            trigger={
              <Button variant="outline">
                <Trash2 /> Clear
              </Button>
            }
            title="Clear offline data?"
            description="Unsynced offline changes on this device will be lost. Data in your account is not affected."
            confirmLabel="Clear data"
            onConfirm={async () => {
              await clearLocalData();
              navigator.serviceWorker?.controller?.postMessage({ type: "CLEAR_PRIVATE_CACHES" });
              toast.success("Offline data cleared");
            }}
          />
        </PreferenceRow>
      </CardContent>
    </Card>
  );
}
