"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { Bell, BellRing, BookOpen, CheckCheck, Receipt, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { ListSkeleton } from "@/components/shared/loading";
import { EmptyState } from "@/components/shared/states";
import { useData } from "@/hooks/use-data";
import { getSupabase } from "@/lib/supabase/client";
import { formatRelative } from "@/lib/format";
import { cn } from "@/lib/utils";
import { countUnread, deleteNotification, listNotifications, markNotificationsRead } from "@/services/reminders";
import type { NotificationRow } from "@/types/database";

export const NOTIFICATIONS_KEY = "notifications";

const ICONS = { bill_reminder: Receipt, reminder: BellRing, bible: BookOpen, system: Bell, test: Bell } as const;

/** Notification center: unread badge, history, and live toasts for new items. */
export function NotificationBell() {
  const router = useRouter();
  const unread = useData([NOTIFICATIONS_KEY, "unread"], () => countUnread(getSupabase()), { refreshInterval: 120_000 });
  const list = useData([NOTIFICATIONS_KEY, "list"], () => listNotifications(getSupabase()));
  const latestSeen = useRef<string | null>(null);

  // Toast when a new notification arrives while the app is open (Realtime refreshes the list).
  useEffect(() => {
    const newest = list.data?.[0];
    if (!newest) return;
    if (latestSeen.current && newest.id !== latestSeen.current && !newest.read_at) {
      toast(newest.title, {
        description: newest.body ?? undefined,
        action: newest.url ? { label: "Open", onClick: () => router.push(newest.url!) } : undefined,
      });
    }
    latestSeen.current = newest.id;
  }, [list.data, router]);

  const markAll = async () => {
    await markNotificationsRead(getSupabase());
    await Promise.all([unread.mutate(0, { revalidate: false }), list.mutate()]);
  };

  const open = async (n: NotificationRow) => {
    if (!n.read_at) {
      await markNotificationsRead(getSupabase(), [n.id]);
      void unread.mutate();
      void list.mutate();
    }
    if (n.url) router.push(n.url);
  };

  const count = unread.data ?? 0;

  return (
    <Sheet>
      <SheetTrigger asChild>
        <Button variant="ghost" size="icon" className="relative" aria-label={`Notifications${count ? `, ${count} unread` : ""}`}>
          <Bell />
          {count > 0 && (
            <span className="absolute top-1 right-1 flex min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] leading-4 font-semibold text-primary-foreground">
              {count > 9 ? "9+" : count}
            </span>
          )}
        </Button>
      </SheetTrigger>
      <SheetContent className="w-full sm:max-w-md">
        <SheetHeader>
          <SheetTitle>Notifications</SheetTitle>
          <SheetDescription>Bill reminders, custom reminders and daily reading.</SheetDescription>
        </SheetHeader>
        <div className="flex justify-end px-4">
          <Button variant="ghost" size="sm" onClick={() => void markAll()} disabled={count === 0}>
            <CheckCheck /> Mark all read
          </Button>
        </div>
        <div className="flex-1 overflow-y-auto px-4 pb-6">
          {list.isLoading && !list.data ? (
            <ListSkeleton rows={5} />
          ) : !list.data?.length ? (
            <EmptyState icon={Bell} title="You're all caught up" description="Reminders you receive will be listed here." />
          ) : (
            <ul className="space-y-1">
              {list.data.map((n) => {
                const Icon = ICONS[n.kind] ?? Bell;
                return (
                  <li key={n.id} className="group flex items-start gap-2">
                    <button
                      type="button"
                      onClick={() => void open(n)}
                      className={cn(
                        "flex min-w-0 flex-1 items-start gap-3 rounded-lg p-2 text-left transition-colors hover:bg-muted",
                        !n.read_at && "bg-accent/40",
                      )}
                    >
                      <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-medium">{n.title}</span>
                        {n.body && <span className="block text-xs text-muted-foreground">{n.body}</span>}
                        <span className="mt-0.5 block text-[11px] text-muted-foreground">
                          {formatRelative(n.created_at)} · {n.status === "sent" ? "Push sent" : n.status === "failed" ? "Push failed" : "In app"}
                        </span>
                      </span>
                      {!n.read_at && <span className="mt-1.5 size-2 shrink-0 rounded-full bg-primary" aria-label="Unread" />}
                    </button>
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      className="mt-2 opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                      aria-label="Delete notification"
                      onClick={async () => {
                        await deleteNotification(getSupabase(), n.id);
                        void list.mutate();
                        void unread.mutate();
                      }}
                    >
                      <Trash2 />
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
