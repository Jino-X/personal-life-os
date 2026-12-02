"use client";

import { useEffect, useMemo } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Field, fieldA11y } from "@/components/shared/field";
import { useAuth } from "@/components/providers/auth-provider";
import { useProfile } from "@/hooks/use-profile";
import { SUPPORTED_CURRENCIES, formatCurrency } from "@/lib/format";
import { toErrorMessage } from "@/lib/errors";
import { profileSchema, type ProfileInput } from "@/schemas/settings";

function timeZones(): string[] {
  try {
    return Intl.supportedValuesOf("timeZone");
  } catch {
    return ["Asia/Kolkata", "UTC"];
  }
}

export function ProfileSection() {
  const { user } = useAuth();
  const { profile, isLoading, save } = useProfile();
  const zones = useMemo(() => timeZones(), []);

  const form = useForm<ProfileInput>({
    resolver: zodResolver(profileSchema),
    defaultValues: { full_name: "", currency: "INR", timezone: "Asia/Kolkata", locale: "en-IN" },
  });
  const { errors, isSubmitting, isDirty } = form.formState;

  useEffect(() => {
    if (profile) {
      form.reset({
        full_name: profile.full_name ?? "",
        currency: profile.currency,
        timezone: profile.timezone,
        locale: profile.locale,
      });
    }
  }, [profile, form]);

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      await save({ ...values, full_name: values.full_name || null });
      form.reset(values);
      toast.success("Profile saved");
    } catch (error) {
      toast.error(toErrorMessage(error));
    }
  });

  const currency = useWatch({ control: form.control, name: "currency" });

  return (
    <Card id="profile">
      <CardHeader>
        <CardTitle>Profile</CardTitle>
        <CardDescription>{user?.email}</CardDescription>
      </CardHeader>
      <form onSubmit={onSubmit} noValidate>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          {isLoading && !profile ? (
            Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-14" />)
          ) : (
            <>
              <Field id="full_name" label="Name" error={errors.full_name?.message}>
                <Input autoComplete="name" {...fieldA11y("full_name", errors.full_name?.message)} {...form.register("full_name")} />
              </Field>
              <Field id="currency" label="Currency" hint={`Preview: ${formatCurrency(125000.5, currency)}`}>
                <Controller
                  control={form.control}
                  name="currency"
                  render={({ field }) => (
                    <Select value={field.value} onValueChange={field.onChange}>
                      <SelectTrigger id="currency" className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {SUPPORTED_CURRENCIES.map((c) => (
                          <SelectItem key={c.code} value={c.code}>
                            {c.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                />
              </Field>
              <Field id="timezone" label="Time zone" hint="Used for reminder delivery times.">
                <Controller
                  control={form.control}
                  name="timezone"
                  render={({ field }) => (
                    <Select value={field.value} onValueChange={field.onChange}>
                      <SelectTrigger id="timezone" className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="max-h-72">
                        {zones.map((zone) => (
                          <SelectItem key={zone} value={zone}>
                            {zone.replace(/_/g, " ")}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                />
              </Field>
              <Field id="locale" label="Number & date format">
                <Controller
                  control={form.control}
                  name="locale"
                  render={({ field }) => (
                    <Select value={field.value} onValueChange={field.onChange}>
                      <SelectTrigger id="locale" className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="en-IN">English (India)</SelectItem>
                        <SelectItem value="ta-IN">தமிழ் (இந்தியா)</SelectItem>
                        <SelectItem value="en-US">English (US)</SelectItem>
                        <SelectItem value="en-GB">English (UK)</SelectItem>
                      </SelectContent>
                    </Select>
                  )}
                />
              </Field>
            </>
          )}
        </CardContent>
        <CardFooter className="mt-4 justify-end border-t pt-4">
          <Button type="submit" disabled={!isDirty || isSubmitting}>
            {isSubmitting && <Loader2 className="animate-spin" />} Save profile
          </Button>
        </CardFooter>
      </form>
    </Card>
  );
}
