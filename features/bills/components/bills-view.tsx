"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlarmClock,
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  MoreHorizontal,
  Pencil,
  Plus,
  Receipt,
  Repeat,
  Trash2,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { ListSkeleton } from "@/components/shared/loading";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState, ErrorState } from "@/components/shared/states";
import { AttachmentPreview, BillEditDialog, MarkPaidDialog, billAmountLabel, type MarkPaidHandler } from "@/features/bills/components/bill-dialogs";
import { BillRemindersSection, RemindersPanel } from "@/features/bills/components/reminders-panel";
import { refreshBills, useBills } from "@/features/bills/hooks";
import { getSupabase } from "@/lib/supabase/client";
import { toErrorMessage } from "@/lib/errors";
import { daysUntil, formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { BILL_TYPE_LABELS } from "@/schemas/bill";
import { deleteBill, getBill, type BillFilter } from "@/services/bills";
import { useQuickActions } from "@/stores/quick-actions-store";
import type { BillRow } from "@/types/database";

export function dueLabel(bill: BillRow): { text: string; tone: "overdue" | "soon" | "later" | "paid" | "none" } {
  if (bill.status === "paid") return { text: bill.paid_on ? `Paid ${formatDate(bill.paid_on)}` : "Paid", tone: "paid" };
  if (!bill.due_date) return { text: "No due date", tone: "none" };
  const days = daysUntil(bill.due_date);
  if (days < 0) return { text: `Overdue by ${-days} day${days === -1 ? "" : "s"}`, tone: "overdue" };
  if (days === 0) return { text: "Due today", tone: "soon" };
  if (days === 1) return { text: "Due tomorrow", tone: "soon" };
  if (days <= 7) return { text: `Due in ${days} days`, tone: "soon" };
  return { text: `Due ${formatDate(bill.due_date)}`, tone: "later" };
}

export function DueBadge({ bill }: { bill: BillRow }) {
  const due = dueLabel(bill);
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 text-xs",
        due.tone === "overdue" && "text-destructive",
        due.tone === "soon" && "text-warning",
        due.tone === "paid" && "text-positive",
        (due.tone === "later" || due.tone === "none") && "text-muted-foreground",
      )}
    >
      {due.tone === "paid" ? <CheckCircle2 className="size-3" /> : due.tone === "overdue" ? <AlertCircle className="size-3" /> : <CalendarClock className="size-3" />}
      {due.text}
    </span>
  );
}

export function BillsView({ markPaid }: { markPaid?: MarkPaidHandler }) {
  const router = useRouter();
  const params = useSearchParams();
  const open = useQuickActions((s) => s.open);
  const view = params.get("tab") === "reminders" ? "reminders" : "bills";
  const [filter, setFilter] = useState<BillFilter>("upcoming");
  const bills = useBills(filter);
  const [selected, setSelected] = useState<BillRow | null>(null);
  const [editing, setEditing] = useState<BillRow | null>(null);
  const [paying, setPaying] = useState<BillRow | null>(null);

  useEffect(() => {
    const action = params.get("action");
    const billId = params.get("bill");
    if (action === "upload") open({ type: "upload-bill" });
    if (action === "reminder") open({ type: "reminder" });
    if (billId) {
      getBill(getSupabase(), billId)
        .then(setSelected)
        .catch(() => toast.error("That bill could not be found."));
    }
    if (action || billId) router.replace(view === "reminders" ? "/bills?tab=reminders" : "/bills", { scroll: false });
  }, [params, open, router, view]);

  const remove = async (bill: BillRow) => {
    try {
      await deleteBill(getSupabase(), bill);
      await refreshBills();
      setSelected(null);
      toast.success("Bill deleted");
    } catch (error) {
      toast.error(toErrorMessage(error));
    }
  };

  const list = bills.data ?? [];

  return (
    <div>
      <PageHeader
        title="Bills & Reminders"
        description="Upload bills, track due dates and get reminded before they're due."
        actions={
          <>
            <Button variant="outline" onClick={() => open({ type: "reminder" })}>
              <AlarmClock /> Add reminder
            </Button>
            <Button onClick={() => open({ type: "upload-bill" })}>
              <Upload /> Upload bill
            </Button>
          </>
        }
      />

      <Tabs value={view} onValueChange={(v) => router.replace(v === "reminders" ? "/bills?tab=reminders" : "/bills", { scroll: false })}>
        <TabsList>
          <TabsTrigger value="bills">Bills</TabsTrigger>
          <TabsTrigger value="reminders">Reminders</TabsTrigger>
        </TabsList>
        <TabsContent value="reminders" className="mt-4">
          <RemindersPanel />
        </TabsContent>
        <TabsContent value="bills" className="mt-4">
      <ToggleGroup
        type="single"
        variant="outline"
        size="sm"
        value={filter}
        onValueChange={(v) => v && setFilter(v as BillFilter)}
        aria-label="Filter bills"
      >
        <ToggleGroupItem value="upcoming">Unpaid</ToggleGroupItem>
        <ToggleGroupItem value="overdue">Overdue</ToggleGroupItem>
        <ToggleGroupItem value="paid">Paid</ToggleGroupItem>
        <ToggleGroupItem value="all">All</ToggleGroupItem>
      </ToggleGroup>

      <div className="mt-4">
        {bills.error && !bills.data ? (
          <ErrorState error={bills.error} onRetry={() => void bills.mutate()} />
        ) : bills.isLoading && !bills.data ? (
          <ListSkeleton rows={6} />
        ) : list.length === 0 ? (
          <EmptyState
            icon={Receipt}
            title={filter === "paid" ? "No paid bills yet" : filter === "overdue" ? "Nothing overdue 🎉" : "No bills here"}
            description="Upload a PDF or photo of a bill — we'll read it on your device and ask you to confirm the details."
            action={
              <Button size="sm" onClick={() => open({ type: "upload-bill" })}>
                <Plus /> Add a bill
              </Button>
            }
          />
        ) : (
          <ul className="divide-y divide-border rounded-xl border border-border bg-card">
            {list.map((bill) => (
              <li key={bill.id} className="flex items-center gap-3 px-3 py-3">
                <button
                  type="button"
                  onClick={() => setSelected(bill)}
                  className="flex min-w-0 flex-1 items-center gap-3 rounded-md text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted">
                    <Receipt className="size-[18px] text-muted-foreground" aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className="truncate text-sm font-medium">{bill.title}</span>
                      {bill.recurrence !== "none" && <Repeat className="size-3 shrink-0 text-muted-foreground" aria-label="Recurring" />}
                    </span>
                    <span className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                      <span>{BILL_TYPE_LABELS[bill.bill_type]}</span>
                      <DueBadge bill={bill} />
                    </span>
                  </span>
                  <span className="shrink-0 text-sm font-semibold tabular">{billAmountLabel(bill)}</span>
                </button>
                {bill.status === "unpaid" && (
                  <Button size="sm" variant="outline" className="hidden sm:inline-flex" onClick={() => setPaying(bill)}>
                    <CheckCircle2 /> Paid
                  </Button>
                )}
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${bill.title}`}>
                      <MoreHorizontal />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    {bill.status === "unpaid" && (
                      <DropdownMenuItem onSelect={() => setPaying(bill)}>
                        <CheckCircle2 /> Mark paid
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuItem onSelect={() => setEditing(bill)}>
                      <Pencil /> Edit
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <ConfirmDialog
                      trigger={
                        <DropdownMenuItem variant="destructive" onSelect={(e) => e.preventDefault()}>
                          <Trash2 /> Delete
                        </DropdownMenuItem>
                      }
                      title="Delete this bill?"
                      description="The bill, its reminders and its attachment are deleted. A linked expense stays in Finance."
                      onConfirm={() => remove(bill)}
                    />
                  </DropdownMenuContent>
                </DropdownMenu>
              </li>
            ))}
          </ul>
        )}
      </div>
        </TabsContent>
      </Tabs>

      <Sheet open={selected !== null} onOpenChange={(o) => !o && setSelected(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
          {selected && (
            <>
              <SheetHeader>
                <SheetTitle>{selected.title}</SheetTitle>
                <SheetDescription>
                  <DueBadge bill={selected} />
                </SheetDescription>
              </SheetHeader>
              <div className="space-y-5 px-4 pb-6">
                <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
                  <Detail label="Amount" value={billAmountLabel(selected)} />
                  <Detail label="Type" value={BILL_TYPE_LABELS[selected.bill_type]} />
                  <Detail label="Merchant" value={selected.merchant} />
                  <Detail label="Bill number" value={selected.bill_number} />
                  <Detail label="Bill date" value={selected.bill_date && formatDate(selected.bill_date)} />
                  <Detail label="Due date" value={selected.due_date && formatDate(selected.due_date)} />
                  <Detail label="Subtotal" value={selected.subtotal !== null ? String(selected.subtotal) : null} />
                  <Detail label="GST / tax" value={selected.tax_amount !== null ? String(selected.tax_amount) : null} />
                  <Detail label="Repeats" value={selected.recurrence === "none" ? "No" : selected.recurrence} />
                  <Detail label="Source" value={selected.extraction_source ? { webllm: "On-device AI", heuristic: "Pattern matching", manual: "Manual" }[selected.extraction_source] : "Manual"} />
                </dl>
                {selected.description && <p className="text-sm text-muted-foreground">{selected.description}</p>}
                {selected.transaction_id && (
                  <Badge variant="secondary" className="gap-1">
                    <CheckCircle2 className="size-3" /> Recorded in Finance
                  </Badge>
                )}
                <BillRemindersSection bill={selected} />
                <AttachmentPreview bill={selected} />
                <div className="flex flex-wrap gap-2">
                  {selected.status === "unpaid" && (
                    <Button onClick={() => setPaying(selected)}>
                      <CheckCircle2 /> Mark paid
                    </Button>
                  )}
                  <Button variant="outline" onClick={() => setEditing(selected)}>
                    <Pencil /> Edit
                  </Button>
                </div>
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>

      <BillEditDialog
        bill={editing}
        onOpenChange={(o) => {
          if (!o) {
            setEditing(null);
            setSelected(null);
          }
        }}
      />
      <MarkPaidDialog
        bill={paying}
        onMarkPaid={markPaid}
        onOpenChange={(o) => {
          if (!o) {
            setPaying(null);
            setSelected(null);
          }
        }}
      />
    </div>
  );
}

function Detail({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="truncate font-medium capitalize">{value || "—"}</dd>
    </div>
  );
}
