"use client";

import { useAuth } from "@/components/providers/auth-provider";
import { useProfile } from "@/hooks/use-profile";
import { formatDate } from "@/lib/format";

function partOfDay(hour: number): string {
  if (hour < 5) return "Good night";
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

export function Greeting() {
  const { user } = useAuth();
  const { profile } = useProfile();
  const now = new Date();
  const name = profile?.full_name?.split(" ")[0] || user?.email?.split("@")[0] || "";
  return (
    <div className="space-y-1">
      <p className="text-sm text-muted-foreground">
        {formatDate(now, { weekday: "long", day: "numeric", month: "long" })}
      </p>
      <h1 className="text-2xl font-semibold tracking-tight">
        {partOfDay(now.getHours())}
        {name ? `, ${name}` : ""}
      </h1>
    </div>
  );
}
