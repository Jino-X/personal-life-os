"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2, Mail } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { Field, fieldA11y } from "@/components/shared/field";
import { getSupabase } from "@/lib/supabase/client";
import { toErrorMessage } from "@/lib/errors";
import { loginSchema, magicLinkSchema, safeNextPath, type LoginInput } from "@/schemas/auth";

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNextPath(params.get("next"));
  const [sendingLink, setSendingLink] = useState(false);

  const form = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
  });
  const { errors, isSubmitting } = form.formState;

  const onSubmit = form.handleSubmit(async (values) => {
    const { error } = await getSupabase().auth.signInWithPassword(values);
    if (error) {
      toast.error(error.message === "Invalid login credentials" ? "Incorrect email or password." : toErrorMessage(error));
      return;
    }
    router.replace(next);
    router.refresh();
  });

  const sendMagicLink = async () => {
    const parsed = magicLinkSchema.safeParse({ email: form.getValues("email") });
    if (!parsed.success) {
      form.setError("email", { message: parsed.error.issues[0]?.message ?? "Enter a valid email" });
      return;
    }
    setSendingLink(true);
    const { error } = await getSupabase().auth.signInWithOtp({
      email: parsed.data.email,
      options: {
        shouldCreateUser: false,
        emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`,
      },
    });
    setSendingLink(false);
    if (error) toast.error(toErrorMessage(error));
    else toast.success("Check your inbox for a sign-in link.");
  };

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      <Field id="email" label="Email" error={errors.email?.message}>
        <Input type="email" autoComplete="email" inputMode="email" {...fieldA11y("email", errors.email?.message)} {...form.register("email")} />
      </Field>
      <Field id="password" label="Password" error={errors.password?.message}>
        <Input
          type="password"
          autoComplete="current-password"
          {...fieldA11y("password", errors.password?.message)}
          {...form.register("password")}
        />
      </Field>
      <div className="flex justify-end">
        <Link href="/forgot-password" className="text-xs text-muted-foreground hover:text-foreground">
          Forgot password?
        </Link>
      </div>
      <Button type="submit" size="lg" className="w-full" disabled={isSubmitting}>
        {isSubmitting && <Loader2 className="animate-spin" />} Sign in
      </Button>
      <div className="flex items-center gap-3">
        <Separator className="flex-1" />
        <span className="text-xs text-muted-foreground">or</span>
        <Separator className="flex-1" />
      </div>
      <Button type="button" variant="outline" size="lg" className="w-full" onClick={sendMagicLink} disabled={sendingLink}>
        {sendingLink ? <Loader2 className="animate-spin" /> : <Mail />} Email me a sign-in link
      </Button>
    </form>
  );
}
