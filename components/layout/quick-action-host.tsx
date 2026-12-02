"use client";

import dynamic from "next/dynamic";
import { useQuickActions } from "@/stores/quick-actions-store";

const ExpenseFormDialog = dynamic(() =>
  import("@/features/finance/components/expense-form-dialog").then((m) => m.ExpenseFormDialog),
);
const IncomeFormDialog = dynamic(() =>
  import("@/features/finance/components/income-form-dialog").then((m) => m.IncomeFormDialog),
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
    default:
      return null;
  }
}
