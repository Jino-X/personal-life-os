"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { Brand } from "@/components/layout/brand";
import { NAV_ITEMS, isActive } from "@/components/layout/nav-config";
import { NotificationBell } from "@/components/layout/notification-bell";
import { SyncStatus } from "@/components/layout/sync-status";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { UserMenu } from "@/components/layout/user-menu";

export function TopNav({ actions }: { actions?: ReactNode }) {
  const pathname = usePathname();
  const current = NAV_ITEMS.find((item) => isActive(pathname, item.href));

  return (
    <header className="sticky top-0 z-30 border-b border-border bg-background/80 pt-safe backdrop-blur-xl">
      <div className="flex h-14 items-center gap-3 px-4 lg:px-8">
        <div className="lg:hidden">
          <Brand collapsed />
        </div>
        <p className="truncate text-sm font-medium text-muted-foreground lg:text-foreground">
          {current?.label ?? "Life OS"}
        </p>
        <div className="ml-auto flex items-center gap-1">
          <SyncStatus />
          {actions}
          <NotificationBell />
          <ThemeToggle />
          <UserMenu />
        </div>
      </div>
    </header>
  );
}
