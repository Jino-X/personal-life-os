import type { Metadata } from "next";
import Link from "next/link";
import { AuthCard } from "@/features/auth/components/auth-card";
import { SignupForm } from "@/features/auth/components/signup-form";
import { publicEnv } from "@/lib/env";

export const metadata: Metadata = { title: "Create account" };

export default function SignupPage() {
  if (!publicEnv.allowSignup) {
    return (
      <AuthCard title="Sign-ups are closed" description="This Life OS is private to its owner.">
        <Link href="/login" className="text-sm font-medium hover:underline">
          Back to sign in
        </Link>
      </AuthCard>
    );
  }
  return (
    <AuthCard
      title="Create your Life OS"
      description="Your data stays in your own Supabase project."
      footer={
        <>
          Already have an account?{" "}
          <Link href="/login" className="font-medium text-foreground hover:underline">
            Sign in
          </Link>
        </>
      }
    >
      <SignupForm />
    </AuthCard>
  );
}
