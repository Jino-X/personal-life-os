import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

const TONES = {
  default: "bg-muted text-foreground",
  positive: "bg-positive/12 text-positive",
  negative: "bg-destructive/12 text-destructive",
  warning: "bg-warning/12 text-warning",
  primary: "bg-primary/12 text-primary",
  info: "bg-info/12 text-info",
} as const;

export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  tone = "default",
  loading,
  className,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  icon?: LucideIcon;
  tone?: keyof typeof TONES;
  loading?: boolean;
  className?: string;
}) {
  return (
    <Card size="sm" className={cn("animate-fade-in", className)}>
      <CardContent className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-1.5">
          <p className="text-xs font-medium text-muted-foreground">{label}</p>
          {loading ? (
            <Skeleton className="h-7 w-28" />
          ) : (
            <p className="truncate text-xl font-semibold tracking-tight tabular sm:text-2xl">{value}</p>
          )}
          {hint && !loading && <div className="text-xs text-muted-foreground">{hint}</div>}
        </div>
        {Icon && (
          <div className={cn("flex size-9 shrink-0 items-center justify-center rounded-lg", TONES[tone])}>
            <Icon className="size-[18px]" aria-hidden />
          </div>
        )}
      </CardContent>
    </Card>
  );
}
