"use client";

import { useEffect, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Archive, ArchiveRestore, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardAction } from "@/components/ui/card";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Field, fieldA11y } from "@/components/shared/field";
import { ListSkeleton } from "@/components/shared/loading";
import { useUserId } from "@/components/providers/auth-provider";
import { CategoryDot } from "@/features/finance/components/finance-selects";
import { refreshFinance, useCategories, usePaymentMethods } from "@/features/finance/hooks";
import { getSupabase } from "@/lib/supabase/client";
import { toErrorMessage } from "@/lib/errors";
import { CATEGORY_ICONS } from "@/lib/icons";
import { cn } from "@/lib/utils";
import {
  createCategory,
  createPaymentMethod,
  deleteCategory,
  deletePaymentMethod,
  updateCategory,
  updatePaymentMethod,
} from "@/services/finance";
import {
  CATEGORY_COLORS,
  PAYMENT_METHOD_LABELS,
  categorySchema,
  paymentMethodSchema,
  type CategoryInput,
  type PaymentMethodInput,
} from "@/schemas/finance";
import type { CategoryKind, ExpenseCategoryRow, PaymentMethodRow } from "@/types/database";

export function CategoriesPanel() {
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <CategoryList kind="expense" title="Expense categories" />
      <CategoryList kind="income" title="Income categories" />
      <PaymentMethodList />
    </div>
  );
}

function CategoryList({ kind, title }: { kind: CategoryKind; title: string }) {
  const { data, isLoading } = useCategories(kind);
  const [editing, setEditing] = useState<ExpenseCategoryRow | "new" | null>(null);

  const toggleArchive = async (row: ExpenseCategoryRow) => {
    try {
      await updateCategory(getSupabase(), row.id, { archived: !row.archived });
      await refreshFinance();
    } catch (error) {
      toast.error(toErrorMessage(error));
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm">{title}</CardTitle>
        <CardAction>
          <Button size="sm" variant="outline" onClick={() => setEditing("new")}>
            <Plus /> Add
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent>
        {isLoading && !data ? (
          <ListSkeleton rows={6} />
        ) : (
          <ul className="space-y-0.5">
            {(data ?? []).map((row) => (
              <li key={row.id} className={cn("flex items-center gap-2 rounded-lg px-1.5 py-1.5", row.archived && "opacity-50")}>
                <CategoryDot color={row.color} icon={row.icon} />
                <span className="min-w-0 flex-1 truncate text-sm">{row.name}</span>
                {row.archived && <Badge variant="outline">Archived</Badge>}
                <Button variant="ghost" size="icon-xs" aria-label={`Edit ${row.name}`} onClick={() => setEditing(row)}>
                  <Pencil />
                </Button>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label={row.archived ? `Restore ${row.name}` : `Archive ${row.name}`}
                  onClick={() => void toggleArchive(row)}
                >
                  {row.archived ? <ArchiveRestore /> : <Archive />}
                </Button>
                <ConfirmDialog
                  trigger={
                    <Button variant="ghost" size="icon-xs" aria-label={`Delete ${row.name}`}>
                      <Trash2 />
                    </Button>
                  }
                  title={`Delete “${row.name}”?`}
                  description="Existing transactions keep their amounts but become uncategorised. Archive instead to hide it from pickers."
                  onConfirm={async () => {
                    try {
                      await deleteCategory(getSupabase(), row.id);
                      await refreshFinance();
                    } catch (error) {
                      toast.error(toErrorMessage(error));
                    }
                  }}
                />
              </li>
            ))}
          </ul>
        )}
      </CardContent>
      <CategoryDialog
        kind={kind}
        category={editing === "new" ? null : editing}
        open={editing !== null}
        onOpenChange={(open) => !open && setEditing(null)}
      />
    </Card>
  );
}

function CategoryDialog({
  kind,
  category,
  open,
  onOpenChange,
}: {
  kind: CategoryKind;
  category: ExpenseCategoryRow | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const userId = useUserId();
  const form = useForm<CategoryInput>({
    resolver: zodResolver(categorySchema),
    defaultValues: { name: "", kind, color: CATEGORY_COLORS[0], icon: "tag" },
  });
  const { errors, isSubmitting } = form.formState;

  useEffect(() => {
    if (open) {
      form.reset(
        category
          ? { name: category.name, kind: category.kind, color: category.color, icon: category.icon }
          : { name: "", kind, color: CATEGORY_COLORS[Math.floor(Math.random() * CATEGORY_COLORS.length)], icon: "tag" },
      );
    }
  }, [open, category, kind, form]);

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      if (category) await updateCategory(getSupabase(), category.id, values);
      else await createCategory(getSupabase(), { ...values, user_id: userId! });
      await refreshFinance();
      toast.success(category ? "Category updated" : "Category added");
      onOpenChange(false);
    } catch (error) {
      toast.error(toErrorMessage(error));
    }
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{category ? "Edit category" : `New ${kind} category`}</DialogTitle>
          <DialogDescription>Pick a name, color and icon.</DialogDescription>
        </DialogHeader>
        <form id="category-form" onSubmit={onSubmit} className="grid gap-4" noValidate>
          <Field id="category-name" label="Name" error={errors.name?.message} required>
            <Input {...fieldA11y("category-name", errors.name?.message)} {...form.register("name")} />
          </Field>
          <Field id="category-color" label="Color">
            <Controller
              control={form.control}
              name="color"
              render={({ field }) => (
                <div id="category-color" role="radiogroup" aria-label="Color" className="flex flex-wrap gap-2">
                  {CATEGORY_COLORS.map((color) => (
                    <button
                      key={color}
                      type="button"
                      role="radio"
                      aria-checked={field.value === color}
                      aria-label={color}
                      onClick={() => field.onChange(color)}
                      className={cn(
                        "size-7 rounded-full ring-offset-2 ring-offset-background transition",
                        field.value === color && "ring-2 ring-foreground",
                      )}
                      style={{ backgroundColor: color }}
                    />
                  ))}
                </div>
              )}
            />
          </Field>
          <Field id="category-icon" label="Icon">
            <Controller
              control={form.control}
              name="icon"
              render={({ field }) => (
                <div id="category-icon" role="radiogroup" aria-label="Icon" className="grid grid-cols-8 gap-1.5">
                  {Object.entries(CATEGORY_ICONS).map(([name, Icon]) => (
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
                  ))}
                </div>
              )}
            />
          </Field>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" form="category-form" disabled={isSubmitting}>
            {isSubmitting && <Loader2 className="animate-spin" />} Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PaymentMethodList() {
  const userId = useUserId();
  const { data, isLoading } = usePaymentMethods();
  const [editing, setEditing] = useState<PaymentMethodRow | "new" | null>(null);
  const form = useForm<PaymentMethodInput>({
    resolver: zodResolver(paymentMethodSchema),
    defaultValues: { name: "", method_type: "upi" },
  });
  const { errors, isSubmitting } = form.formState;

  useEffect(() => {
    if (editing === "new") form.reset({ name: "", method_type: "upi" });
    else if (editing) form.reset({ name: editing.name, method_type: editing.method_type });
  }, [editing, form]);

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      if (editing && editing !== "new") await updatePaymentMethod(getSupabase(), editing.id, values);
      else await createPaymentMethod(getSupabase(), { ...values, user_id: userId! });
      await refreshFinance();
      setEditing(null);
    } catch (error) {
      toast.error(toErrorMessage(error));
    }
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm">Payment methods</CardTitle>
        <CardAction>
          <Button size="sm" variant="outline" onClick={() => setEditing("new")}>
            <Plus /> Add
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent>
        {isLoading && !data ? (
          <ListSkeleton rows={5} />
        ) : (
          <ul className="space-y-0.5">
            {(data ?? []).map((row) => (
              <li key={row.id} className="flex items-center gap-2 rounded-lg px-1.5 py-1.5">
                <span className="min-w-0 flex-1 truncate text-sm">{row.name}</span>
                <Badge variant="secondary">{PAYMENT_METHOD_LABELS[row.method_type]}</Badge>
                <Button variant="ghost" size="icon-xs" aria-label={`Edit ${row.name}`} onClick={() => setEditing(row)}>
                  <Pencil />
                </Button>
                <ConfirmDialog
                  trigger={
                    <Button variant="ghost" size="icon-xs" aria-label={`Delete ${row.name}`}>
                      <Trash2 />
                    </Button>
                  }
                  title={`Delete “${row.name}”?`}
                  description="Existing transactions keep their amounts; the payment method is cleared."
                  onConfirm={async () => {
                    try {
                      await deletePaymentMethod(getSupabase(), row.id);
                      await refreshFinance();
                    } catch (error) {
                      toast.error(toErrorMessage(error));
                    }
                  }}
                />
              </li>
            ))}
          </ul>
        )}
      </CardContent>
      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing && editing !== "new" ? "Edit payment method" : "New payment method"}</DialogTitle>
            <DialogDescription>For example “HDFC Credit Card” or “GPay”.</DialogDescription>
          </DialogHeader>
          <form id="pm-form" onSubmit={onSubmit} className="grid gap-4" noValidate>
            <Field id="pm-name" label="Name" error={errors.name?.message} required>
              <Input {...fieldA11y("pm-name", errors.name?.message)} {...form.register("name")} />
            </Field>
            <Field id="pm-type" label="Type">
              <Controller
                control={form.control}
                name="method_type"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger id="pm-type" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {Object.entries(PAYMENT_METHOD_LABELS).map(([value, label]) => (
                        <SelectItem key={value} value={value}>
                          {label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </Field>
          </form>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)}>
              Cancel
            </Button>
            <Button type="submit" form="pm-form" disabled={isSubmitting}>
              {isSubmitting && <Loader2 className="animate-spin" />} Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
