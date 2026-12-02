"use client";

import { useEffect } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Field, fieldA11y } from "@/components/shared/field";
import { ListSkeleton } from "@/components/shared/loading";
import { useUserId } from "@/components/providers/auth-provider";
import { AmountInput } from "@/features/finance/components/amount-input";
import { refreshSavings, useContributions } from "@/features/savings/hooks";
import { getSupabase } from "@/lib/supabase/client";
import { toErrorMessage } from "@/lib/errors";
import { formatCurrency, formatDate, toISODate } from "@/lib/format";
import { CATEGORY_ICONS } from "@/lib/icons";
import { cn } from "@/lib/utils";
import { addContribution, createGoal, deleteContribution, updateGoal } from "@/services/savings";
import {
  CATEGORY_COLORS,
  contributionSchema,
  savingsGoalSchema,
  type ContributionFormValues,
  type ContributionInput,
  type SavingsGoalFormValues,
  type SavingsGoalInput,
} from "@/schemas/finance";
import type { SavingsGoalRow } from "@/types/database";

const GOAL_ICONS = ["piggy-bank", "plane", "home", "car", "graduation-cap", "heart-pulse", "gift", "smartphone", "shield", "baby", "laptop", "landmark"];

export function GoalFormDialog({
  open,
  goal,
  currency,
  onOpenChange,
}: {
  open: boolean;
  goal: SavingsGoalRow | null;
  currency: string;
  onOpenChange: (open: boolean) => void;
}) {
  const userId = useUserId();
  const form = useForm<SavingsGoalFormValues, unknown, SavingsGoalInput>({
    resolver: zodResolver(savingsGoalSchema),
    defaultValues: { name: "", target_amount: "", target_date: "", color: CATEGORY_COLORS[1], icon: "piggy-bank", notes: "" },
  });
  const { errors, isSubmitting } = form.formState;

  useEffect(() => {
    if (!open) return;
    form.reset(
      goal
        ? {
            name: goal.name,
            target_amount: String(goal.target_amount),
            target_date: goal.target_date ?? "",
            color: goal.color,
            icon: goal.icon,
            notes: goal.notes ?? "",
          }
        : { name: "", target_amount: "", target_date: "", color: CATEGORY_COLORS[1], icon: "piggy-bank", notes: "" },
    );
  }, [open, goal, form]);

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      if (goal) await updateGoal(getSupabase(), goal.id, values);
      else await createGoal(getSupabase(), { ...values, user_id: userId!, currency });
      await refreshSavings();
      toast.success(goal ? "Goal updated" : "Goal created");
      onOpenChange(false);
    } catch (error) {
      toast.error(toErrorMessage(error));
    }
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{goal ? "Edit goal" : "New savings goal"}</DialogTitle>
          <DialogDescription>Emergency fund, a trip, a new laptop…</DialogDescription>
        </DialogHeader>
        <form id="goal-form" onSubmit={onSubmit} className="grid gap-4" noValidate>
          <Field id="goal-name" label="Goal" error={errors.name?.message} required>
            <Input placeholder="Emergency fund" {...fieldA11y("goal-name", errors.name?.message)} {...form.register("name")} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="goal-target" label="Target amount" error={errors.target_amount?.message} required>
              <AmountInput currency={currency} {...fieldA11y("goal-target", errors.target_amount?.message)} {...form.register("target_amount")} />
            </Field>
            <Field id="goal-date" label="Target date" error={errors.target_date?.message}>
              <Input type="date" className="h-12" {...fieldA11y("goal-date", errors.target_date?.message)} {...form.register("target_date")} />
            </Field>
          </div>
          <Field id="goal-color" label="Color">
            <Controller
              control={form.control}
              name="color"
              render={({ field }) => (
                <div id="goal-color" role="radiogroup" aria-label="Color" className="flex flex-wrap gap-2">
                  {CATEGORY_COLORS.map((color) => (
                    <button
                      key={color}
                      type="button"
                      role="radio"
                      aria-checked={field.value === color}
                      aria-label={color}
                      onClick={() => field.onChange(color)}
                      className={cn("size-7 rounded-full ring-offset-2 ring-offset-background", field.value === color && "ring-2 ring-foreground")}
                      style={{ backgroundColor: color }}
                    />
                  ))}
                </div>
              )}
            />
          </Field>
          <Field id="goal-icon" label="Icon">
            <Controller
              control={form.control}
              name="icon"
              render={({ field }) => (
                <div id="goal-icon" role="radiogroup" aria-label="Icon" className="flex flex-wrap gap-1.5">
                  {GOAL_ICONS.map((name) => {
                    const Icon = CATEGORY_ICONS[name];
                    return (
                      <button
                        key={name}
                        type="button"
                        role="radio"
                        aria-checked={field.value === name}
                        aria-label={name}
                        onClick={() => field.onChange(name)}
                        className={cn(
                          "flex size-9 items-center justify-center rounded-lg border border-border hover:bg-muted",
                          field.value === name && "border-primary bg-accent text-accent-foreground",
                        )}
                      >
                        <Icon className="size-4" />
                      </button>
                    );
                  })}
                </div>
              )}
            />
          </Field>
          <Field id="goal-notes" label="Notes" error={errors.notes?.message}>
            <Textarea rows={2} {...fieldA11y("goal-notes", errors.notes?.message)} {...form.register("notes")} />
          </Field>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" form="goal-form" disabled={isSubmitting}>
            {isSubmitting && <Loader2 className="animate-spin" />} Save goal
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function ContributionDialog({
  goal,
  direction,
  currency,
  onOpenChange,
}: {
  goal: SavingsGoalRow | null;
  direction: "deposit" | "withdraw";
  currency: string;
  onOpenChange: (open: boolean) => void;
}) {
  const userId = useUserId();
  const history = useContributions(goal?.id ?? null);
  const form = useForm<ContributionFormValues, unknown, ContributionInput>({
    resolver: zodResolver(contributionSchema),
    defaultValues: { amount: "", direction, contributed_on: toISODate(), note: "" },
  });
  const { errors, isSubmitting } = form.formState;

  useEffect(() => {
    if (goal) form.reset({ amount: "", direction, contributed_on: toISODate(), note: "" });
  }, [goal, direction, form]);

  const onSubmit = form.handleSubmit(async (values) => {
    if (!goal) return;
    const amount = values.direction === "withdraw" ? -values.amount : values.amount;
    if (values.direction === "withdraw" && values.amount > goal.current_amount) {
      form.setError("amount", { message: `You can withdraw at most ${formatCurrency(goal.current_amount, currency)}` });
      return;
    }
    try {
      await addContribution(getSupabase(), {
        id: crypto.randomUUID(),
        user_id: userId!,
        goal_id: goal.id,
        amount,
        contributed_on: values.contributed_on,
        note: values.note,
      });
      await refreshSavings();
      void history.mutate();
      toast.success(values.direction === "withdraw" ? "Withdrawal recorded" : "Money added to goal");
      form.reset({ amount: "", direction: values.direction, contributed_on: toISODate(), note: "" });
    } catch (error) {
      toast.error(toErrorMessage(error));
    }
  });

  return (
    <Dialog open={goal !== null} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{goal?.name}</DialogTitle>
          <DialogDescription>
            {goal && `${formatCurrency(goal.current_amount, currency)} of ${formatCurrency(goal.target_amount, currency)} saved`}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} className="grid gap-4" noValidate>
          <Controller
            control={form.control}
            name="direction"
            render={({ field }) => (
              <ToggleGroup type="single" variant="outline" value={field.value} onValueChange={(v) => v && field.onChange(v)} className="w-full">
                <ToggleGroupItem value="deposit" className="flex-1">
                  Add money
                </ToggleGroupItem>
                <ToggleGroupItem value="withdraw" className="flex-1">
                  Withdraw
                </ToggleGroupItem>
              </ToggleGroup>
            )}
          />
          <div className="grid gap-4 sm:grid-cols-[1fr_160px]">
            <Field id="contribution-amount" label="Amount" error={errors.amount?.message} required>
              <AmountInput currency={currency} autoFocus {...fieldA11y("contribution-amount", errors.amount?.message)} {...form.register("amount")} />
            </Field>
            <Field id="contribution-date" label="Date" error={errors.contributed_on?.message}>
              <Input type="date" className="h-12" {...fieldA11y("contribution-date")} {...form.register("contributed_on")} />
            </Field>
          </div>
          <Field id="contribution-note" label="Note">
            <Input {...fieldA11y("contribution-note")} {...form.register("note")} />
          </Field>
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting && <Loader2 className="animate-spin" />} Save
          </Button>
        </form>

        <div className="space-y-2 border-t pt-4">
          <p className="text-xs font-medium text-muted-foreground">History</p>
          {history.isLoading && !history.data ? (
            <ListSkeleton rows={3} />
          ) : !history.data?.length ? (
            <p className="text-sm text-muted-foreground">No contributions yet.</p>
          ) : (
            <ul className="max-h-56 divide-y divide-border overflow-y-auto">
              {history.data.map((c) => (
                <li key={c.id} className="flex items-center gap-2 py-2 text-sm">
                  <span className="w-24 shrink-0 text-xs text-muted-foreground">{formatDate(c.contributed_on)}</span>
                  <span className="min-w-0 flex-1 truncate text-muted-foreground">{c.note}</span>
                  <span className={cn("font-medium tabular", c.amount < 0 ? "text-destructive" : "text-positive")}>
                    {formatCurrency(c.amount, currency, { signed: true })}
                  </span>
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    aria-label="Delete entry"
                    onClick={async () => {
                      try {
                        await deleteContribution(getSupabase(), c.id);
                        await refreshSavings();
                        void history.mutate();
                      } catch (error) {
                        toast.error(toErrorMessage(error));
                      }
                    }}
                  >
                    <Trash2 />
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
