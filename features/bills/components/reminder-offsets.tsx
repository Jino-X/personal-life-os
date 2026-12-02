"use client";

import { useState } from "react";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

const PRESETS = [0, 1, 3, 5, 7];

export function offsetLabel(days: number): string {
  if (days === 0) return "On the due date";
  if (days === 1) return "1 day before";
  return `${days} days before`;
}

/** Toggle chips for "on the due date / N days before", plus custom values. */
export function ReminderOffsets({ value, onChange }: { value: number[]; onChange: (next: number[]) => void }) {
  const [custom, setCustom] = useState("");
  const toggle = (days: number) =>
    onChange(value.includes(days) ? value.filter((d) => d !== days) : [...value, days].sort((a, b) => a - b));
  const extras = value.filter((d) => !PRESETS.includes(d));

  const addCustom = () => {
    const days = Number.parseInt(custom, 10);
    if (Number.isInteger(days) && days >= 0 && days <= 60 && !value.includes(days) && value.length < 10) {
      onChange([...value, days].sort((a, b) => a - b));
    }
    setCustom("");
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Reminder schedule">
        {[...PRESETS, ...extras].map((days) => {
          const active = value.includes(days);
          return (
            <button
              key={days}
              type="button"
              aria-pressed={active}
              onClick={() => toggle(days)}
              className={cn(
                "inline-flex h-7 items-center gap-1 rounded-full border px-2.5 text-xs transition-colors",
                active ? "border-primary/50 bg-accent text-accent-foreground" : "border-border text-muted-foreground hover:bg-muted",
              )}
            >
              {offsetLabel(days)}
              {active && !PRESETS.includes(days) && <X className="size-3" aria-hidden />}
            </button>
          );
        })}
      </div>
      <div className="flex items-center gap-2">
        <Input
          type="number"
          min={0}
          max={60}
          value={custom}
          onChange={(e) => setCustom(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              addCustom();
            }
          }}
          placeholder="Custom days before"
          className="h-8 w-44"
          aria-label="Custom reminder, days before due date"
        />
        <Button type="button" size="sm" variant="outline" onClick={addCustom} disabled={!custom}>
          <Plus /> Add
        </Button>
      </div>
    </div>
  );
}
