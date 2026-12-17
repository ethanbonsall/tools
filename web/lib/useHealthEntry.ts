import {
  useMutation,
  useMutationState,
  useQueryClient,
} from "@tanstack/react-query";
import { toast } from "sonner";
import { dailyFields, type Entry } from "./healthEntry";
import {
  isWeightGoalHit,
  todayISO,
  type HealthProfile,
  type WeightGoal,
} from "./health";
import { supabase } from "./supabaseClient";

type Change = { date: string; entry: Entry };

export function useHealthEntry(
  userId: string | null,
  profile: HealthProfile | null,
  goals: WeightGoal[],
) {
  const client = useQueryClient();
  const mutationKey = ["health", userId, "entry"];
  const pending = useMutationState({
    filters: { mutationKey, status: "pending" },
    select: (m) => m.state.variables as Change,
  });
  const save = useMutation({
    mutationKey,
    scope: { id: "health:" + userId },
    mutationFn: async ({ date, entry }: Change) => {
      if (!userId) throw Error("Signed out");
      const owner = { user_id: userId };
      // Partial upserts change only the fields in this check-in.
      const { data: log } = await supabase
        .from("health_daily_logs")
        .upsert(
          { ...owner, log_date: date, ...dailyFields(entry) },
          { onConflict: "user_id,log_date" },
        )
        .select("id")
        .single()
        .throwOnError();
      const daily_log_id = log.id;
      if (
        entry.kind === "Weight" &&
        profile &&
        entry.value != null &&
        date === todayISO()
      ) {
        const weight = entry.value;
        await supabase
          .from("health_profiles")
          .update({ current_weight: weight })
          .eq("user_id", userId)
          .throwOnError();
        const reached = goals
          .filter(
            (g) =>
              !g.hit &&
              isWeightGoalHit(profile.goal_type, weight, g.target_weight),
          )
          .map((g) => g.id);
        if (reached.length)
          await supabase
            .from("health_weight_goals")
            .update({ hit: true })
            .eq("user_id", userId)
            .in("id", reached)
            .throwOnError();
      }
      if (entry.kind === "Food") {
        const { id, ...fields } = entry.meal;
        const table = supabase.from("health_meals");
        if (entry.remove)
          await table
            .delete()
            .eq("id", id)
            .eq("daily_log_id", daily_log_id)
            .eq("user_id", userId)
            .throwOnError();
        else {
          const { data: meal } = await table
            .upsert(
              { ...owner, daily_log_id, ...fields },
              { onConflict: "daily_log_id,meal_type" },
            )
            .select("id")
            .single()
            .throwOnError();
          // Keep legacy item rows in sync with the editable meal description.
          const lines = fields.description
            ? fields.description
                .split("\n")
                .map((v) => v.trim())
                .filter(Boolean)
            : [];
          if (id > 0)
            await supabase
              .from("health_meal_items")
              .delete()
              .eq("meal_id", meal.id)
              .eq("user_id", userId)
              .throwOnError();
          if (lines.length)
            await supabase
              .from("health_meal_items")
              .insert(
                lines.map((description, sort_order) => ({
                  ...owner,
                  meal_id: meal.id,
                  description,
                  sort_order,
                })),
              )
              .throwOnError();
        }
      }
      if (entry.kind === "Exercise") {
        const { id, ...fields } = entry.exercise;
        const table = supabase.from("health_exercises");
        if (id < 0)
          await table
            .insert({ ...owner, daily_log_id, ...fields })
            .throwOnError();
        else
          await (entry.remove ? table.delete() : table.update(fields))
            .eq("user_id", userId)
            .eq("daily_log_id", daily_log_id)
            .eq("id", id)
            .throwOnError();
      }
    },
    onError: () => toast.error("Couldn’t save your entry. Please try again."),
    onSettled: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: ["health", userId] }),
        client.invalidateQueries({ queryKey: ["home", userId, "health"] }),
      ]);
    },
  });
  return { save, pending };
}
