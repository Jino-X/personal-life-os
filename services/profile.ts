import type { TypedSupabaseClient } from "@/lib/supabase/client";
import type { AppSettingsRow, ProfileRow, TablesUpdate } from "@/types/database";

export async function fetchProfile(supabase: TypedSupabaseClient, userId: string): Promise<ProfileRow | null> {
  const { data, error } = await supabase.from("profiles").select("*").eq("id", userId).maybeSingle();
  if (error) throw error;
  return data;
}

export async function updateProfile(
  supabase: TypedSupabaseClient,
  userId: string,
  patch: TablesUpdate<"profiles">,
): Promise<ProfileRow> {
  const { data, error } = await supabase.from("profiles").update(patch).eq("id", userId).select("*").single();
  if (error) throw error;
  return data;
}

export async function fetchSettings(supabase: TypedSupabaseClient, userId: string): Promise<AppSettingsRow | null> {
  const { data, error } = await supabase.from("app_settings").select("*").eq("user_id", userId).maybeSingle();
  if (error) throw error;
  return data;
}

export async function updateSettings(
  supabase: TypedSupabaseClient,
  userId: string,
  patch: TablesUpdate<"app_settings">,
): Promise<AppSettingsRow> {
  const { data, error } = await supabase
    .from("app_settings")
    .update(patch)
    .eq("user_id", userId)
    .select("*")
    .single();
  if (error) throw error;
  return data;
}
