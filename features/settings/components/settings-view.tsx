"use client";

import { PageHeader } from "@/components/shared/page-header";
import { AssistantSection } from "@/features/settings/components/assistant-section";
import { DataSection } from "@/features/settings/components/data-section";
import { NotificationsSection } from "@/features/settings/components/notifications-section";
import { PreferencesSection } from "@/features/settings/components/preferences-section";
import { ProfileSection } from "@/features/settings/components/profile-section";
import { DeviceSection, SecuritySection } from "@/features/settings/components/security-section";

export function SettingsView() {
  return (
    <div className="space-y-6">
      <PageHeader title="Settings" description="Profile, preferences, notifications, security and this device." />
      <div className="grid gap-6">
        <ProfileSection />
        <PreferencesSection />
        <NotificationsSection />
        <AssistantSection />
        <SecuritySection />
        <DeviceSection />
        <DataSection />
      </div>
    </div>
  );
}
