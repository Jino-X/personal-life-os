"use client";

import Link from "next/link";
import { AlarmClock, BookPlus, LockKeyhole, Mic, Minus, Plus, Upload, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAssistantStore } from "@/stores/assistant-store";
import { useQuickActions, type QuickAction } from "@/stores/quick-actions-store";

type Item = { label: string; icon: LucideIcon } & ({ action: QuickAction } | { href: string } | { assistant: true });

/** Dashboard quick actions (each opens an app-wide dialog or deep link). */
export const QUICK_ACTIONS: Item[] = [
  { label: "Add expense", icon: Minus, action: { type: "expense" } },
  { label: "Add income", icon: Plus, action: { type: "income" } },
  { label: "Upload bill", icon: Upload, action: { type: "upload-bill" } },
  { label: "Add reminder", icon: AlarmClock, action: { type: "reminder" } },
  { label: "Secure note", icon: LockKeyhole, action: { type: "secure-note" } },
  { label: "Study material", icon: BookPlus, action: { type: "study-material" } },
  { label: "Voice assistant", icon: Mic, assistant: true },
];

export function QuickActions({ items = QUICK_ACTIONS }: { items?: Item[] }) {
  const open = useQuickActions((s) => s.open);
  const openAssistant = useAssistantStore((s) => s.setOpen);
  return (
    <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 scrollbar-none lg:mx-0 lg:flex-wrap lg:px-0">
      {items.map((item) => {
        const Icon = item.icon;
        if ("assistant" in item) {
          return (
            <Button key={item.label} variant="outline" className="shrink-0" onClick={() => openAssistant(true)}>
              <Icon /> {item.label}
            </Button>
          );
        }
        if ("href" in item) {
          return (
            <Button key={item.label} variant="outline" className="shrink-0" asChild>
              <Link href={item.href}>
                <Icon /> {item.label}
              </Link>
            </Button>
          );
        }
        return (
          <Button key={item.label} variant="outline" className="shrink-0" onClick={() => open(item.action)}>
            <Icon /> {item.label}
          </Button>
        );
      })}
    </div>
  );
}
