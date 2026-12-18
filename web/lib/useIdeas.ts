import {
  useMutation,
  useMutationState,
  useQueryClient,
} from "@tanstack/react-query";
import { toast } from "sonner";
import { useRequireAuth } from "./auth";
import { useEntries, type Entry } from "./entries";
import { readIdea, revise, writeIdea, type Change, type Idea } from "./ideas";
import { supabase } from "./supabaseClient";
import { notifySync } from "./sync";

type Edit = { id: number; change: Change };
const tooLong = "This idea is too long. Shorten the description or step notes.";

export function useIdeas() {
  const { userId, loading } = useRequireAuth();
  const { items, query, save } = useEntries("ideas");
  const client = useQueryClient();
  const key = ["ideas", userId, "all", "full"];
  const mutationKey = ["ideas", userId, "edit"];
  // Replay only pending edits over confirmed rows. A failed check drops out
  // without reverting later clicks, even when the panel has been closed.
  const pending = useMutationState({
    filters: { mutationKey, status: "pending" },
    select: (m) => m.state.variables as Edit,
  });
  const ideas = items.map((row) =>
    pending
      .filter((e) => e.id === row.id)
      .reduce((idea, e) => revise(idea, e.change), readIdea(row)),
  );
  const edit = useMutation({
    mutationKey,
    scope: { id: "ideas" },
    mutationFn: async ({ id, change }: Edit) => {
      await client.cancelQueries({ queryKey: key });
      const row = client
        .getQueryData<Entry[]>(key)
        ?.find((item) => item.id === id);
      if (!row || !userId) throw Error("Idea unavailable");
      const idea = revise(readIdea(row), change);
      const details = writeIdea(idea);
      if (details.length > 30000) throw Error(tooLong);
      const { error } = await supabase
        .from("workspace_entries")
        .update({ title: idea.title, details })
        .eq("id", id)
        .eq("section", "ideas")
        .eq("user_id", userId)
        .select("id")
        .single();
      if (error) throw error;
      return { ...row, title: idea.title, details };
    },
    onSuccess: (row) => {
      client.setQueryData<Entry[]>(key, (rows) =>
        rows?.map((r) => (r.id === row.id ? row : r)),
      );
      void client.invalidateQueries({
        queryKey: ["ideas", userId, "all", "summary"],
      });
      notifySync(userId, "ideas");
    },
    onError: () => toast.error("Couldn’t save changes. Please try again."),
  });
  function update(idea: Idea, change: Change) {
    if (writeIdea(revise(idea, change)).length > 30000) {
      toast.error(tooLong);
      return false;
    }
    edit.mutate({ id: idea.id, change });
    return true;
  }
  return { ideas, query, save, loading, update };
}
