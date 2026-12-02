"use client";

import { useCallback } from "react";
import { getSupabase } from "@/lib/supabase/client";
import { useUserId } from "@/components/providers/auth-provider";
import { useData } from "@/hooks/use-data";
import { fetchProfile, fetchSettings, updateProfile, updateSettings } from "@/services/profile";
import type { AppSettingsRow, ProfileRow, TablesUpdate } from "@/types/database";

export function useProfile() {
  const userId = useUserId();
  const query = useData<ProfileRow | null>(["profile"], () => fetchProfile(getSupabase(), userId!));
  const save = useCallback(
    async (patch: TablesUpdate<"profiles">) => {
      const next = await updateProfile(getSupabase(), userId!, patch);
      await query.mutate(next, { revalidate: false });
      return next;
    },
    [userId, query],
  );
  return { ...query, profile: query.data ?? null, save };
}

export function useSettings() {
  const userId = useUserId();
  const query = useData<AppSettingsRow | null>(["settings"], () => fetchSettings(getSupabase(), userId!));
  const save = useCallback(
    async (patch: TablesUpdate<"app_settings">) => {
      const next = await updateSettings(getSupabase(), userId!, patch);
      await query.mutate(next, { revalidate: false });
      return next;
    },
    [userId, query],
  );
  return { ...query, settings: query.data ?? null, save };
}

/** The user's display currency (defaults to INR until the profile loads). */
export function useCurrency(): string {
  const { profile } = useProfile();
  return profile?.currency ?? "INR";
}
