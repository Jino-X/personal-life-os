"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { CheckCircle2, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, fieldA11y } from "@/components/shared/field";
import { getSupabase } from "@/lib/supabase/client";
import { toErrorMessage } from "@/lib/errors";
import { signupSchema, type SignupInput } from "@/schemas/auth";
import { useRouter } from "next/navigation";

export function SignupForm() {
  const router = useRouter();
  const [sentTo, setSentTo] = useState<string | null>(null);
  const form = useForm<SignupInput>({
    resolver: zodResolver(signupSchema),
    defaultValues: { fullName: "", email: "", password: "", confirmPassword: "" },
  });
  const { errors, isSubmitting } = form.formState;

  const onSubmit = form.handleSubmit(async ({ fullName, email, password }) => {
    const { data, error } = await getSupabase().auth.signUp({
      email,
      password,
      options: {
        data: { full_name: fullName },
        emailRedirectTo: `${window.location.origin}/auth/callback?next=/overview`,
      },
    });
    if (error) {
      toast.error(toErrorMessage(error));
      return;
    }
    if (data.session) {
      router.replace("/overview");
      router.refresh();
    } else {
      setSentTo(email);
    }
  });

  if (sentTo) {
    return (
      <div className="flex flex-col items-center gap-3 py-4 text-center">
        <CheckCircle2 className="size-8 text-positive" aria-hidden />
        <p className="text-sm">
          We sent a confirmation link to <strong>{sentTo}</strong>. Open it on this device to finish creating your
          account.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      <Field id="fullName" label="Name" error={errors.fullName?.message}>
        <Input autoComplete="name" {...fieldA11y("fullName", errors.fullName?.message)} {...form.register("fullName")} />
      </Field>
      <Field id="email" label="Email" error={errors.email?.message}>
        <Input type="email" autoComplete="email" {...fieldA11y("email", errors.email?.message)} {...form.register("email")} />
      </Field>
      <Field
        id="password"
        label="Password"
        error={errors.password?.message}
        hint="10+ characters with upper & lower case letters and a number."
      >
        <Input type="password" autoComplete="new-password" {...fieldA11y("password", errors.password?.message)} {...form.register("password")} />
      </Field>
      <Field id="confirmPassword" label="Confirm password" error={errors.confirmPassword?.message}>
        <Input
          type="password"
          autoComplete="new-password"
          {...fieldA11y("confirmPassword", errors.confirmPassword?.message)}
          {...form.register("confirmPassword")}
        />
      </Field>
      <Button type="submit" size="lg" className="w-full" disabled={isSubmitting}>
        {isSubmitting && <Loader2 className="animate-spin" />} Create account
      </Button>
    </form>
  );
}
