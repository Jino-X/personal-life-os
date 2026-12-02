"use client";

import type { ComponentProps } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

function currencySymbol(currency: string): string {
  try {
    return (
      new Intl.NumberFormat("en-IN", { style: "currency", currency, currencyDisplay: "narrowSymbol" })
        .formatToParts(0)
        .find((p) => p.type === "currency")?.value ?? currency
    );
  } catch {
    return currency;
  }
}

export function AmountInput({ currency, className, ...props }: ComponentProps<"input"> & { currency: string }) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-lg text-muted-foreground">
        {currencySymbol(currency)}
      </span>
      <Input
        inputMode="decimal"
        autoComplete="off"
        placeholder="0"
        className={cn("h-12 pl-9 text-xl font-semibold tabular", className)}
        {...props}
      />
    </div>
  );
}
