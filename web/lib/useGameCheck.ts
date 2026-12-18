import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useOptionalAuth } from "./auth";
import { supabase } from "./supabaseClient";
import { flushGameCheck, type GameCheck } from "./gameChecks";
import type { Entry } from "./entries";
import { notifySync } from "./sync";

export const gameKey = (owner: string | null, day: string) =>
  ["games", owner, day, "full"] as const;

export function useGameCheck(title: string, day: string) {
  const { userId } = useOptionalAuth();
  const client = useQueryClient();
  const key = gameKey(userId, day);
  const mutationKey = [...key, title];
  const pending = () =>
    client
      .getMutationCache()
      .find({ mutationKey, exact: true, status: "pending" });
  // Update only this game so a rollback cannot undo a different pending check.
  function show(played: boolean) {
    client.setQueryData<Entry[]>(key, (rows) => {
      if (!rows) return rows;
      const others = rows.filter((row) => row.title !== title);
      return played ? [...others, { id: -1, title, day, details: "" }] : others;
    });
  }
  const save = useMutation({
    mutationKey,
    mutationFn: (check: GameCheck) =>
      flushGameCheck(
        check,
        async (played) => {
          const table = supabase.from("workspace_entries");
          const { error } = played
            ? await table.insert({
                user_id: userId,
                section: "games",
                day,
                title,
                details: "",
              })
            : await table
                .delete()
                .eq("user_id", userId)
                .eq("section", "games")
                .eq("day", day)
                .eq("title", title);
          // A second tab may already have checked the same daily puzzle.
          if (error && !(played && error.code === "23505")) throw error;
        },
        () => pending()?.state.variables === check,
      ),
    onError: (_, check) => {
      if (!pending()) return;
      show(check.confirmed);
      toast.error("Couldn’t save changes. Please try again.");
    },
    onSettled: (_data, error) => {
      if (client.isMutating({ mutationKey: key }) === 1) {
        void client.invalidateQueries({ queryKey: key });
        if (!error) notifySync(userId, "games");
      }
    },
  });
  return (desired: boolean) => {
    if (!userId) return;
    const rows = client.getQueryData<Entry[]>(key);
    if (!rows) return;
    const check = pending()?.state.variables as GameCheck | undefined;
    const played = check?.desired ?? rows.some((row) => row.title === title);
    if (played === desired) return;
    void client.cancelQueries({ queryKey: key });
    if (check) {
      check.desired = desired;
      check.changedAt = Date.now();
    } else
      save.mutate({
        desired,
        confirmed: played,
        changedAt: Date.now(),
      });
    show(desired);
  };
}
