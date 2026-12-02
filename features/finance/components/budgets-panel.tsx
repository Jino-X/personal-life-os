"use client";

import { useEffect, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Gauge, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { BudgetUtilization } from "@/components/charts/finance-charts";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Field, fieldA11y } from "@/components/shared/field";
import { ListSkeleton } from "@/components/shared/loading";
import { EmptyState, ErrorState } from "@/components/shared/states";
import { useUserId } from "@/components/providers/auth-provider";
import { AmountInput } from "@/features/finance/components/amount-input";
import { CategorySelect } from "@/features/finance/components/finance-selects";
import { refreshFinance, useBudgetStatus, useBudgets } from "@/features/finance/hooks";
import { getSupabase } from "@/lib/supabase/client";
import { toErrorMessage } from "@/lib/errors";
import { formatCurrency } from "@/lib/format";
import { deleteBudget, saveBudget } from "@/services/finance";
import { budgetSchema, type BudgetFormValues, type BudgetInput } from "@/schemas/finance";
import type { BudgetRow } from "@/types/database";

export function BudgetsPanel({ currency, on }: { currency: string; on: string }) {
  const status = useBudgetStatus(on);
  const budgets = useBudgets();
  const [editing, setEditing] = useState<BudgetRow | null | "new">(null);

  if (status.error && !status.data) return <ErrorState error={status.error} onRetry={() => void status.mutate()} />;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">Monthly or yearly limits, overall or per category.</p>
        <Button size="sm" onClick={() => setEditing("new")}>
          <Plus /> New budget
        </Button>
      </div>

      {status.isLoading && !status.data ? (
        <ListSkeleton rows={3} />
      ) : !status.data?.length ? (
        <EmptyState
          icon={Gauge}
          title="No budgets yet"
          description="Set a monthly limit for groceries, dining or your total spending and track it here and on the dashboard."
          action={
            <Button size="sm" onClick={() => setEditing("new")}>
              Create a budget
            </Button>
          }
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
          <Card>
            <CardContent>
              <BudgetUtilization data={status.data} currency={currency} />
            </CardContent>
          </Card>
          <Card size="sm">
            <CardContent>
              <ul className="divide-y divide-border">
                {status.data.map((row) => {
                  const budget = budgets.data?.find((b) => b.id === row.budget_id);
                  return (
                    <li key={row.budget_id} className="flex items-center gap-2 py-2">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{row.name}</span>
                        <span className="text-xs text-muted-foreground">
                          {formatCurrency(row.amount, currency)} / {row.period === "monthly" ? "month" : "year"} · alert at {row.alert_threshold}%
                        </span>
                      </span>
                      <Button variant="ghost" size="icon-sm" aria-label={`Edit ${row.name} budget`} disabled={!budget} onClick={() => budget && setEditing(budget)}>
                        <Pencil />
                      </Button>
                      <ConfirmDialog
                        trigger={
                          <Button variant="ghost" size="icon-sm" aria-label={`Delete ${row.name} budget`}>
                            <Trash2 />
                          </Button>
                        }
                        title="Delete this budget?"
                        description={`${row.name} · ${formatCurrency(row.amount, currency)}`}
                        onConfirm={async () => {
                          try {
                            await deleteBudget(getSupabase(), row.budget_id);
                            await refreshFinance();
                            toast.success("Budget deleted");
                          } catch (error) {
                            toast.error(toErrorMessage(error));
                          }
                        }}
                      />
                    </li>
                  );
                })}
              </ul>
            </CardContent>
          </Card>
        </div>
      )}

      <BudgetFormDialog
        open={editing !== null}
        budget={editing === "new" ? null : editing}
        currency={currency}
        onOpenChange={(open) => !open && setEditing(null)}
      />
    </div>
  );
}

function BudgetFormDialog({
  open,
  budget,
  currency,
  onOpenChange,
}: {
  open: boolean;
  budget: BudgetRow | null;
  currency: string;
  onOpenChange: (open: boolean) => void;
}) {
  const userId = useUserId();
  const form = useForm<BudgetFormValues, unknown, BudgetInput>({
    resolver: zodResolver(budgetSchema),
    defaultValues: { category_id: null, amount: "", period: "monthly", alert_threshold: 80 },
  });
  const { errors, isSubmitting } = form.formState;

  useEffect(() => {
    if (!open) return;
    form.reset(
      budget
        ? {
            category_id: budget.category_id,
            amount: String(budget.amount),
            period: budget.period,
            alert_threshold: budget.alert_threshold,
          }
        : { category_id: null, amount: "", period: "monthly", alert_threshold: 80 },
    );
  }, [open, budget, form]);

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      await saveBudget(getSupabase(), { ...values, user_id: userId! }, budget?.id);
      await refreshFinance();
      toast.success(budget ? "Budget updated" : "Budget created");
      onOpenChange(false);
    } catch (error) {
      toast.error(
        (error as { code?: string }).code === "23505"
          ? "You already have a budget for that category and period."
          : toErrorMessage(error),
      );
    }
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{budget ? "Edit budget" : "New budget"}</DialogTitle>
          <DialogDescription>Leave the category empty to budget all spending.</DialogDescription>
        </DialogHeader>
        <form id="budget-form" onSubmit={onSubmit} className="grid gap-4" noValidate>
          <Field id="budget-category" label="Category">
            <Controller
              control={form.control}
              name="category_id"
              render={({ field }) => (
                <CategorySelect id="budget-category" kind="expense" value={field.value} onChange={field.onChange} placeholder="All spending" />
              )}
            />
          </Field>
          <Field id="budget-amount" label="Limit" error={errors.amount?.message} required>
            <AmountInput currency={currency} {...fieldA11y("budget-amount", errors.amount?.message)} {...form.register("amount")} />
          </Field>
          <div className="grid grid-cols-2 gap-4">
            <Field id="budget-period" label="Period">
              <Controller
                control={form.control}
                name="period"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger id="budget-period" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="monthly">Monthly</SelectItem>
                      <SelectItem value="yearly">Yearly</SelectItem>
                    </SelectContent>
                  </Select>
                )}
              />
            </Field>
            <Field id="budget-alert" label="Warn at (%)" error={errors.alert_threshold?.message}>
              <Input type="number" min={1} max={100} {...fieldA11y("budget-alert", errors.alert_threshold?.message)} {...form.register("alert_threshold")} />
            </Field>
          </div>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" form="budget-form" disabled={isSubmitting}>
            {isSubmitting && <Loader2 className="animate-spin" />} Save budget
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
