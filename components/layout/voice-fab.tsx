"use client";

import { usePathname } from "next/navigation";
import { Mic } from "lucide-react";
import { useAssistantStore } from "@/stores/assistant-store";
import { cn } from "@/lib/utils";

/** Floating entry point to the voice assistant, available on every screen. */
export function VoiceFab() {
  const pathname = usePathname();
  const open = useAssistantStore((s) => s.open);
  const setOpen = useAssistantStore((s) => s.setOpen);
  if (pathname.startsWith("/assistant") || open) return null;
  return (
    <button
      type="button"
      onClick={() => setOpen(true)}
      aria-label="Open voice assistant"
      className={cn(
        "fixed right-4 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-40 flex size-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg shadow-primary/20 transition-transform outline-none hover:scale-105 focus-visible:ring-4 focus-visible:ring-ring/50 active:scale-95 lg:right-8 lg:bottom-8",
      )}
    >
      <Mic className="size-6" aria-hidden />
    </button>
  );
}
