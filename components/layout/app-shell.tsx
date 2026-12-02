"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { useTheme } from "next-themes";
import { AuthProvider, useAuth } from "@/components/providers/auth-provider";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { BottomNav } from "@/components/layout/bottom-nav";
import { InstallPrompt } from "@/components/layout/install-prompt";
import { QuickActionHost } from "@/components/layout/quick-action-host";
import { PushProvider } from "@/components/providers/push-provider";
import { VaultAutoLock } from "@/features/vault/components/vault-auto-lock";
import { RealtimeSync } from "@/components/providers/realtime-sync";
import { TopNav } from "@/components/layout/top-nav";
import { VoiceFab } from "@/components/layout/voice-fab";
import { SetupRequired } from "@/components/shared/setup-required";
import { ShellSkeleton } from "@/components/shared/loading";
import { useSettings } from "@/hooks/use-profile";
import { isSupabaseConfigured } from "@/lib/env";

export function AppShell({ children }: { children: ReactNode }) {
  if (!isSupabaseConfigured) return <SetupRequired />;
  return (
    <AuthProvider>
      <AuthGate>
        <PreferencesSync />
        <RealtimeSync />
        <PushProvider />
        <VaultAutoLock />
        <QuickActionHost />
        <div className="flex min-h-dvh">
          <AppSidebar />
          <div className="flex min-w-0 flex-1 flex-col">
            <TopNav />
            <main id="main" className="mx-auto w-full max-w-7xl flex-1 px-4 pt-4 pb-32 lg:px-8 lg:pt-6 lg:pb-12">
              <InstallPrompt />
              {children}
            </main>
          </div>
          <BottomNav />
          <VoiceFab />
        </div>
      </AuthGate>
    </AuthProvider>
  );
}

function AuthGate({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  if (loading || !user) return <ShellSkeleton />;
  return <>{children}</>;
}

/** Applies the account's saved theme once per session on a new device. */
function PreferencesSync() {
  const { settings } = useSettings();
  const { setTheme } = useTheme();
  const applied = useRef(false);
  useEffect(() => {
    if (settings && !applied.current) {
      applied.current = true;
      setTheme(settings.theme);
    }
  }, [settings, setTheme]);
  return null;
}
