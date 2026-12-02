"use client";

import { PageHeader } from "@/components/shared/page-header";
import { PreferencesSection } from "@/features/settings/components/preferences-section";
import { ProfileSection } from "@/features/settings/components/profile-section";
import { DeviceSection, SecuritySection } from "@/features/settings/components/security-section";

export function SettingsView() {
  return (
    <div className="space-y-6">
      <PageHeader title="Settings" description="Profile, preferences, security and this device." />
      <div className="grid gap-6">
        <ProfileSection />
        <PreferencesSection />
        <SecuritySection />
        <DeviceSection />
      </div>
    </div>
  );
}
