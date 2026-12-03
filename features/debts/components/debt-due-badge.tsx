import { AlertCircle, CalendarClock, CheckCircle2 } from "lucide-react";
import { dueState, dueText } from "@/features/debts/lib/summary";
import { cn } from "@/lib/utils";
import type { DebtRow } from "@/types/database";

/** "Due in 3 days" / "Overdue by 2 days" / "Settled …", coloured by urgency. */
export function DebtDueBadge({ debt, className }: { debt: DebtRow; className?: string }) {
  const { tone } = dueState(debt);
  const Icon = tone === "settled" ? CheckCircle2 : tone === "overdue" ? AlertCircle : CalendarClock;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 text-xs",
        tone === "overdue" && "text-destructive",
        tone === "soon" && "text-warning",
        tone === "settled" && "text-positive",
        (tone === "later" || tone === "none") && "text-muted-foreground",
        className,
      )}
    >
      <Icon className="size-3" aria-hidden />
      {dueText(debt)}
    </span>
  );
}
