"use client";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useCategories, usePaymentMethods } from "@/features/finance/hooks";
import { NamedIcon } from "@/lib/icons";
import type { CategoryKind } from "@/types/database";

export function CategoryDot({ color, icon }: { color: string | null; icon?: string | null }) {
  return (
    <span
      className="flex size-5 shrink-0 items-center justify-center rounded-md"
      style={{ backgroundColor: `${color ?? "#94a3b8"}26`, color: color ?? "#94a3b8" }}
      aria-hidden
    >
      <NamedIcon icon={icon} className="size-3" />
    </span>
  );
}

export function CategorySelect({
  id,
  kind,
  value,
  onChange,
  allowNone = true,
  placeholder = "Category",
  className,
}: {
  id?: string;
  kind?: CategoryKind;
  value: string | null | undefined;
  onChange: (value: string | null) => void;
  allowNone?: boolean;
  placeholder?: string;
  className?: string;
}) {
  const { data: categories = [] } = useCategories(kind);
  const visible = categories.filter((c) => !c.archived || c.id === value);
  return (
    <Select value={value ?? "none"} onValueChange={(v) => onChange(v === "none" ? null : v)}>
      <SelectTrigger id={id} className={className ?? "w-full"} aria-label={placeholder}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent className="max-h-72">
        {allowNone && <SelectItem value="none">{kind ? "Uncategorised" : "All categories"}</SelectItem>}
        {visible.map((c) => (
          <SelectItem key={c.id} value={c.id}>
            <CategoryDot color={c.color} icon={c.icon} />
            {c.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function PaymentMethodSelect({
  id,
  value,
  onChange,
  className,
}: {
  id?: string;
  value: string | null | undefined;
  onChange: (value: string | null) => void;
  className?: string;
}) {
  const { data: methods = [] } = usePaymentMethods();
  return (
    <Select value={value ?? "none"} onValueChange={(v) => onChange(v === "none" ? null : v)}>
      <SelectTrigger id={id} className={className ?? "w-full"} aria-label="Payment method">
        <SelectValue placeholder="Payment method" />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="none">Not specified</SelectItem>
        {methods
          .filter((m) => !m.archived || m.id === value)
          .map((m) => (
            <SelectItem key={m.id} value={m.id}>
              {m.name}
            </SelectItem>
          ))}
      </SelectContent>
    </Select>
  );
}
