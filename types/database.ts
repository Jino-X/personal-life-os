/**
 * Database types for the Supabase schema in supabase/migrations.
 *
 * Kept in the same shape as `supabase gen types typescript` output so it can
 * be regenerated with `npm run db:types` once a project is linked. Row types
 * are written out; Insert/Update are derived to keep the file maintainable.
 */

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

type Timestamps = { created_at: string; updated_at: string };

/** Insert = required keys + everything else optional. */
type InsertOf<Row, Required extends keyof Row> = Pick<Row, Required> & Partial<Omit<Row, Required>>;

type Table<Row, Required extends keyof Row> = {
  Row: Row;
  Insert: InsertOf<Row, Required>;
  Update: Partial<Row>;
  Relationships: [];
};

// ---------------------------------------------------------------------------
// Phase 1 — foundation
// ---------------------------------------------------------------------------

export type ProfileRow = {
  id: string;
  full_name: string | null;
  avatar_url: string | null;
  currency: string;
  locale: string;
  timezone: string;
  onboarded_at: string | null;
} & Timestamps;

export type ContentLanguage = "en" | "ta";
export type ThemePreference = "dark" | "light" | "system";

export type AppSettingsRow = {
  id: string;
  user_id: string;
  theme: ThemePreference;
  content_language: ContentLanguage;
  news_categories: string[];
  bible_translation_en: string;
  bible_translation_ta: string | null;
  bible_plan_id: string | null;
  bible_plan_started_on: string | null;
  bible_reminder_enabled: boolean;
  bible_reminder_time: string;
  bill_reminder_time: string;
  push_enabled: boolean;
  vault_auto_lock_minutes: number;
  assistant_voice_enabled: boolean;
  assistant_model: string | null;
} & Timestamps;

export type Database = {
  public: {
    Tables: {
      profiles: Table<ProfileRow, "id">;
      app_settings: Table<AppSettingsRow, "user_id">;
    };
    Views: { [_ in never]: never };
    Functions: {
      ensure_user_bootstrap: { Args: Record<string, never>; Returns: undefined };
    };
    Enums: { [_ in never]: never };
    CompositeTypes: { [_ in never]: never };
  };
};

type PublicSchema = Database["public"];
export type Tables<T extends keyof PublicSchema["Tables"]> = PublicSchema["Tables"][T]["Row"];
export type TablesInsert<T extends keyof PublicSchema["Tables"]> = PublicSchema["Tables"][T]["Insert"];
export type TablesUpdate<T extends keyof PublicSchema["Tables"]> = PublicSchema["Tables"][T]["Update"];
