"use client";

import dynamic from "next/dynamic";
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
const BillUploadDialog = dynamic(() =>
  import("@/features/bills/components/bill-upload-dialog").then((m) => m.BillUploadDialog),
);

/** Renders whichever create/edit dialog was requested through useQuickActions. */
export function QuickActionHost() {
  const action = useQuickActions((s) => s.action);
  const close = useQuickActions((s) => s.close);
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
    case "upload-bill":
      return <BillUploadDialog open onOpenChange={onOpenChange} />;
    default:
      return null;
  }
}
