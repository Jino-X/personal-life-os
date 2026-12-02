"use client";

import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { ContentLanguage } from "@/types/database";

/** English / Tamil switch for Bible and News content. */
export function LanguageToggle({ value, onChange }: { value: ContentLanguage; onChange: (lang: ContentLanguage) => void }) {
  return (
    <ToggleGroup
      type="single"
      variant="outline"
      size="sm"
      value={value}
      onValueChange={(v) => v && onChange(v as ContentLanguage)}
      aria-label="Content language"
    >
      <ToggleGroupItem value="en" aria-label="English">
        English
      </ToggleGroupItem>
      <ToggleGroupItem value="ta" aria-label="Tamil" lang="ta">
        தமிழ்
      </ToggleGroupItem>
    </ToggleGroup>
  );
}
