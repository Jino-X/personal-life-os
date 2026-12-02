"use client";

import { useTheme } from "next-themes";
import { toast } from "sonner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useSettings } from "@/hooks/use-profile";
import { toErrorMessage } from "@/lib/errors";
import type { AppSettingsRow, ContentLanguage, ThemePreference, TablesUpdate } from "@/types/database";

export function PreferencesSection() {
  const { settings, save } = useSettings();
  const { setTheme } = useTheme();

  const update = async (patch: TablesUpdate<"app_settings">, message = "Preferences saved") => {
    try {
      await save(patch);
      toast.success(message);
    } catch (error) {
      toast.error(toErrorMessage(error));
    }
  };

  return (
    <Card id="preferences">
      <CardHeader>
        <CardTitle>Preferences</CardTitle>
        <CardDescription>Appearance and language for Bible &amp; News content.</CardDescription>
      </CardHeader>
      <CardContent className="divide-y divide-border">
        {!settings ? (
          <Skeleton className="h-24" />
        ) : (
          <>
            <PreferenceRow label="Theme" description="Dark is the default.">
              <Select
                value={settings.theme}
                onValueChange={(value) => {
                  setTheme(value);
                  void update({ theme: value as ThemePreference });
                }}
              >
                <SelectTrigger className="w-40" aria-label="Theme">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="dark">Dark</SelectItem>
                  <SelectItem value="light">Light</SelectItem>
                  <SelectItem value="system">System</SelectItem>
                </SelectContent>
              </Select>
            </PreferenceRow>
            <LanguageRow settings={settings} onChange={(value) => void update({ content_language: value })} />
          </>
        )}
      </CardContent>
    </Card>
  );
}

function LanguageRow({ settings, onChange }: { settings: AppSettingsRow; onChange: (v: ContentLanguage) => void }) {
  return (
    <PreferenceRow
      label="Bible & News language"
      description="Default language for scripture, devotionals and news. You can switch on each page too."
    >
      <Select value={settings.content_language} onValueChange={(v) => onChange(v as ContentLanguage)}>
        <SelectTrigger className="w-40" aria-label="Content language">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="en">English</SelectItem>
          <SelectItem value="ta">தமிழ் (Tamil)</SelectItem>
        </SelectContent>
      </Select>
    </PreferenceRow>
  );
}

export function PreferenceRow({
  label,
  description,
  children,
}: {
  label: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
      <div className="space-y-0.5">
        <p className="text-sm font-medium">{label}</p>
        {description && <p className="text-xs text-muted-foreground">{description}</p>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}
