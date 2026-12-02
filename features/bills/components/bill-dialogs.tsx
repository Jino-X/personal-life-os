"use client";

import { useEffect, useState } from "react";
import { Download, ExternalLink, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Field } from "@/components/shared/field";
import { PaymentMethodSelect } from "@/features/finance/components/finance-selects";
import { BillForm, SubmitBillButton, billToValues } from "@/features/bills/components/bill-form";
import { refreshBills } from "@/features/bills/hooks";
import { getSupabase } from "@/lib/supabase/client";
import { toErrorMessage } from "@/lib/errors";
import { formatCurrency, toISODate } from "@/lib/format";
import { billFileUrl } from "@/services/bills";
import { markBillPaid } from "@/services/reminders";
import type { BillRow } from "@/types/database";

export function BillEditDialog({ bill, onOpenChange }: { bill: BillRow | null; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog open={bill !== null} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[94dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Edit bill</DialogTitle>
          <DialogDescription>{bill?.title}</DialogDescription>
        </DialogHeader>
        {bill && (
          <BillForm
            key={bill.id}
            bill={bill}
            initial={billToValues(bill)}
            onSaved={() => onOpenChange(false)}
            footer={({ submitting, canSubmit }) => (
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                  Cancel
                </Button>
                <SubmitBillButton submitting={submitting} canSubmit={canSubmit} label="Save changes" />
              </DialogFooter>
            )}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

export type MarkPaidHandler = (
  bill: BillRow,
  options: { paidOn: string; recordExpense: boolean; amount?: number; paymentMethodId: string | null },
) => Promise<void>;

const defaultMarkPaid: MarkPaidHandler = async (bill, options) => {
  await markBillPaid(getSupabase(), bill.id, options);
};

export function MarkPaidDialog({
  bill,
  onOpenChange,
  onMarkPaid = defaultMarkPaid,
}: {
  bill: BillRow | null;
  onOpenChange: (open: boolean) => void;
  onMarkPaid?: MarkPaidHandler;
}) {
  const [paidOn, setPaidOn] = useState(toISODate());
  const [amount, setAmount] = useState("");
  const [recordExpense, setRecordExpense] = useState(true);
  const [methodId, setMethodId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!bill) return;
    queueMicrotask(() => {
      setPaidOn(toISODate());
      setAmount(bill.amount !== null ? String(bill.amount) : "");
      setRecordExpense(!bill.transaction_id);
      setMethodId(null);
    });
  }, [bill]);

  const submit = async () => {
    if (!bill) return;
    const value = Number.parseFloat(amount.replace(/[^\d.]/g, ""));
    if (recordExpense && !(value > 0)) {
      toast.error("Enter the amount you paid.");
      return;
    }
    setBusy(true);
    try {
      await onMarkPaid(bill, { paidOn, recordExpense, amount: Number.isFinite(value) ? value : undefined, paymentMethodId: methodId });
      await refreshBills();
      toast.success("Marked as paid");
      onOpenChange(false);
    } catch (error) {
      toast.error(toErrorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={bill !== null} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Mark as paid</DialogTitle>
          <DialogDescription>{bill?.title}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <div className="grid grid-cols-2 gap-4">
            <Field id="paid-on" label="Paid on">
              <Input id="paid-on" type="date" value={paidOn} onChange={(e) => setPaidOn(e.target.value)} />
            </Field>
            <Field id="paid-amount" label="Amount paid">
              <Input id="paid-amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
            </Field>
          </div>
          {!bill?.transaction_id && (
            <>
              <label className="flex items-center gap-2 text-sm">
                <Checkbox checked={recordExpense} onCheckedChange={(v) => setRecordExpense(v === true)} />
                Record as an expense in Finance
              </label>
              {recordExpense && (
                <Field id="paid-method" label="Paid with">
                  <PaymentMethodSelect id="paid-method" value={methodId} onChange={setMethodId} />
                </Field>
              )}
            </>
          )}
          {bill && bill.recurrence !== "none" && (
            <p className="text-xs text-muted-foreground">The next {bill.recurrence} bill will be scheduled automatically.</p>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={() => void submit()} disabled={busy || !paidOn}>
            {busy && <Loader2 className="animate-spin" />} Mark paid
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Shows a private attachment through a short-lived signed URL. */
export function AttachmentPreview({ bill }: { bill: BillRow }) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!bill.attachment_path) return;
    let cancelled = false;
    billFileUrl(getSupabase(), bill.attachment_path)
      .then((signed) => !cancelled && setUrl(signed))
      .catch((e) => !cancelled && setError(toErrorMessage(e)));
    return () => {
      cancelled = true;
    };
  }, [bill.attachment_path]);

  if (!bill.attachment_path) return null;
  if (error) return <p className="text-sm text-destructive">{error}</p>;
  if (!url) return <Skeleton className="h-64 w-full rounded-xl" />;

  return (
    <div className="space-y-2">
      <div className="overflow-hidden rounded-xl border border-border bg-muted/40">
        {bill.attachment_mime === "application/pdf" ? (
          <iframe src={url} title={`${bill.title} attachment`} className="h-96 w-full" />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL
          <img src={url} alt={`${bill.title} attachment`} className="max-h-96 w-full object-contain" />
        )}
      </div>
      <div className="flex gap-2">
        <Button variant="outline" size="sm" asChild>
          <a href={url} target="_blank" rel="noreferrer noopener">
            <ExternalLink /> Open
          </a>
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={async () => {
            try {
              window.location.href = await billFileUrl(getSupabase(), bill.attachment_path!, true);
            } catch (e) {
              toast.error(toErrorMessage(e));
            }
          }}
        >
          <Download /> Download
        </Button>
      </div>
    </div>
  );
}

export function billAmountLabel(bill: BillRow): string {
  return bill.amount !== null ? formatCurrency(bill.amount, bill.currency) : "—";
}
