"use client";

import { useEffect } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useQuickActions } from "@/stores/quick-actions-store";

const ExpenseFormDialog = dynamic(() =>
  import("@/features/finance/components/expense-form-dialog").then((m) => m.ExpenseFormDialog),
);
const IncomeFormDialog = dynamic(() =>
  import("@/features/finance/components/income-form-dialog").then((m) => m.IncomeFormDialog),
);
const ReminderDialog = dynamic(() =>
  import("@/features/bills/components/reminder-dialog").then((m) => m.ReminderDialog),
);
const MaterialDialog = dynamic(() =>
  import("@/features/library/components/material-dialog").then((m) => m.MaterialDialog),
);
const BillUploadDialog = dynamic(() =>
  import("@/features/bills/components/bill-upload-dialog").then((m) => m.BillUploadDialog),
);

/** Renders whichever create/edit dialog was requested through useQuickActions. */
export function QuickActionHost() {
  const router = useRouter();
  const action = useQuickActions((s) => s.action);
  const close = useQuickActions((s) => s.close);

  // Secure notes need the vault to be unlocked, so they open inside the vault page.
  useEffect(() => {
    if (action?.type !== "secure-note") return;
    const params = new URLSearchParams({ action: "new-note" });
    if (action.defaults?.title) params.set("title", action.defaults.title);
    if (action.defaults?.body) params.set("body", action.defaults.body);
    close();
    router.push(`/vault?${params.toString()}`);
  }, [action, close, router]);

  const onOpenChange = (open: boolean) => {
    if (!open) close();
  };

  switch (action?.type) {
    case "expense":
      return (
        <ExpenseFormDialog
          open
          onOpenChange={onOpenChange}
          editId={action.editId}
          defaults={action.defaults}
          origin={action.origin}
        />
      );
    case "income":
      return (
        <IncomeFormDialog
          open
          onOpenChange={onOpenChange}
          editId={action.editId}
          defaults={action.defaults}
          origin={action.origin}
        />
      );
    case "reminder":
      return <ReminderDialog open onOpenChange={onOpenChange} defaults={action.defaults} />;
    case "study-material":
      return <MaterialDialog open onOpenChange={onOpenChange} defaults={action.defaults} />;
    case "upload-bill":
      return <BillUploadDialog open onOpenChange={onOpenChange} />;
    default:
      return null;
  }
}
