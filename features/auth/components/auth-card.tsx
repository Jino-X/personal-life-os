import Link from "next/link";
import type { ReactNode } from "react";
import { BrandMark } from "@/components/layout/brand";

export function AuthCard({
  title,
  description,
  children,
  footer,
}: {
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div className="w-full max-w-sm animate-fade-in space-y-6">
      <div className="flex flex-col items-center gap-3 text-center">
        <Link href="/login" aria-label="Personal Life OS">
          <BrandMark className="size-11" />
        </Link>
        <div className="space-y-1">
          <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
          {description && <p className="text-sm text-muted-foreground">{description}</p>}
        </div>
      </div>
      <div className="rounded-2xl border border-border bg-card p-6 shadow-sm">{children}</div>
      {footer && <div className="text-center text-sm text-muted-foreground">{footer}</div>}
    </div>
  );
}
