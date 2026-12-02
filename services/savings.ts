import type { TypedSupabaseClient } from "@/lib/supabase/client";
import type {
  SavingsContributionRow,
  SavingsGoalRow,
  SavingsTrendRow,
  TablesInsert,
  TablesUpdate,
} from "@/types/database";

type Client = TypedSupabaseClient;

export async function listGoals(supabase: Client, includeArchived = false): Promise<SavingsGoalRow[]> {
  let query = supabase.from("savings_goals").select("*").order("status").order("created_at", { ascending: false });
  if (!includeArchived) query = query.neq("status", "archived");
  const { data, error } = await query;
  if (error) throw error;
  return data;
}

export async function createGoal(supabase: Client, input: TablesInsert<"savings_goals">): Promise<SavingsGoalRow> {
  const { data, error } = await supabase.from("savings_goals").insert(input).select("*").single();
  if (error) throw error;
  return data;
}

export async function updateGoal(supabase: Client, id: string, patch: TablesUpdate<"savings_goals">) {
  const { data, error } = await supabase.from("savings_goals").update(patch).eq("id", id).select("*").single();
  if (error) throw error;
  return data;
}

export async function deleteGoal(supabase: Client, id: string) {
  const { error } = await supabase.from("savings_goals").delete().eq("id", id);
  if (error) throw error;
}

export async function listContributions(supabase: Client, goalId: string): Promise<SavingsContributionRow[]> {
  const { data, error } = await supabase
    .from("savings_contributions")
    .select("*")
    .eq("goal_id", goalId)
    .order("contributed_on", { ascending: false })
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data;
}

export async function addContribution(supabase: Client, input: TablesInsert<"savings_contributions">) {
  const { data, error } = await supabase.from("savings_contributions").insert(input).select("*").single();
  if (error) throw error;
  return data;
}

export async function deleteContribution(supabase: Client, id: string) {
  const { error } = await supabase.from("savings_contributions").delete().eq("id", id);
  if (error) throw error;
}

export async function getSavingsTrend(supabase: Client, months = 12): Promise<SavingsTrendRow[]> {
  const { data, error } = await supabase.rpc("savings_trend", { p_months: months });
  if (error) throw error;
  return data.map((r) => ({ month: r.month, contributed: Number(r.contributed), cumulative: Number(r.cumulative) }));
}

export async function getTotalSaved(supabase: Client): Promise<{ saved: number; target: number }> {
  const { data, error } = await supabase
    .from("savings_goals")
    .select("current_amount, target_amount, status")
    .neq("status", "archived");
  if (error) throw error;
  return data.reduce(
    (acc, g) => ({ saved: acc.saved + Number(g.current_amount), target: acc.target + Number(g.target_amount) }),
    { saved: 0, target: 0 },
  );
}
