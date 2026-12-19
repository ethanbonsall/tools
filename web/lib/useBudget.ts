import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "./supabaseClient";
import { blankPlan, planSchema, type Plan } from "./budget";

type Saved = { plan: Plan; revision: string };
export function useBudget(owner: string | null) {
  const client = useQueryClient();
  const key = ["budget", owner];
  const query = useQuery<Saved | null>({
    queryKey: key,
    enabled: !!owner,
    refetchOnMount: "always",
    queryFn: async () => {
      const { data, error } = await supabase
        .from("finance_plans")
        .select("plan,revision")
        .eq("user_id", owner)
        .maybeSingle();
      if (error) throw error;
      return data
        ? { revision: data.revision, plan: planSchema.parse(data.plan) }
        : null;
    },
  });
  const save = useMutation({
    mutationKey: key,
    scope: { id: "budget:" + owner },
    gcTime: 0,
    mutationFn: async ({
      plan,
      revision,
    }: {
      plan: Plan;
      revision: string | null;
    }) => {
      if (!owner) throw Error();
      const row = {
        user_id: owner,
        plan: planSchema.parse(plan),
        revision: crypto.randomUUID(),
      };
      const table = supabase.from("finance_plans");
      const result = await (
        revision
          ? table.update(row).eq("user_id", owner).eq("revision", revision)
          : table.insert(row)
      )
        .select("plan,revision")
        .single();
      if (result.error) throw result.error;
      return result.data as Saved;
    },
    onMutate: async ({ plan, revision }) => {
      await client.cancelQueries({ queryKey: key });
      const prior = client.getQueryData<Saved | null>(key);
      client.setQueryData(key, { plan, revision });
      return prior;
    },
    onSuccess: (data) => client.setQueryData(key, data),
    onError: (_, __, prior) => {
      client.setQueryData(key, prior);
      toast.error("Couldn’t save the plan. Check for changes and try again.");
    },
    onSettled: () => client.invalidateQueries({ queryKey: key }),
  });
  return {
    query,
    plan: query.data?.plan ?? blankPlan,
    saving: save.isPending,
    save: save.mutateAsync,
  };
}
