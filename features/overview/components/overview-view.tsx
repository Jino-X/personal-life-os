"use client";

import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import { NAV_ITEMS } from "@/components/layout/nav-config";
import { Greeting } from "@/features/overview/components/greeting";

export function OverviewView() {
  return (
    <div className="space-y-6">
      <Greeting />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {NAV_ITEMS.filter((item) => item.href !== "/overview").map((item) => {
          const Icon = item.icon;
          return (
            <Link key={item.href} href={item.href} className="group rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
              <Card size="sm" className="transition-colors group-hover:bg-muted/50">
                <CardContent className="flex items-center gap-3">
                  <span className="flex size-9 items-center justify-center rounded-lg bg-accent text-accent-foreground">
                    <Icon className="size-[18px]" aria-hidden />
                  </span>
                  <span className="text-sm font-medium">{item.label}</span>
                </CardContent>
              </Card>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
