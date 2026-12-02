"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Mic } from "lucide-react";
import { cn } from "@/lib/utils";

/** Floating entry point to the voice assistant, available on every screen. */
export function VoiceFab() {
  const pathname = usePathname();
  if (pathname.startsWith("/assistant")) return null;
  return (
    <Link
      href="/assistant?listen=1"
      aria-label="Open voice assistant"
      className={cn(
        "fixed right-4 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-40 flex size-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg shadow-primary/20 transition-transform hover:scale-105 active:scale-95 lg:right-8 lg:bottom-8",
      )}
    >
      <Mic className="size-6" aria-hidden />
    </Link>
  );
}
