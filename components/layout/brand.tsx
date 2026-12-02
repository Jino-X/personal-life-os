import Link from "next/link";
import { cn } from "@/lib/utils";

export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 512 512" aria-hidden className={cn("size-8 shrink-0", className)}>
      <defs>
        <linearGradient id="brand-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#5eead4" />
          <stop offset="1" stopColor="#22c3a6" />
        </linearGradient>
      </defs>
      <rect width="512" height="512" rx="112" className="fill-foreground/[0.06] dark:fill-white/[0.06]" />
      <circle cx="256" cy="256" r="132" fill="none" stroke="url(#brand-g)" strokeWidth="36" />
      <path
        d="M206 186v140h104"
        fill="none"
        className="stroke-foreground"
        strokeWidth="36"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="356" cy="164" r="26" fill="#5eead4" />
    </svg>
  );
}

export function Brand({ collapsed = false }: { collapsed?: boolean }) {
  return (
    <Link href="/overview" className="flex items-center gap-2.5 rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
      <BrandMark />
      {!collapsed && (
        <span className="flex flex-col leading-none">
          <span className="text-sm font-semibold tracking-tight">Life OS</span>
          <span className="text-[11px] text-muted-foreground">Personal</span>
        </span>
      )}
    </Link>
  );
}
