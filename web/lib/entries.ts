import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "./supabaseClient";
import { useOptionalAuth } from "./auth";
import { gameKey } from "./useGameCheck";
import { dateKey } from "./workspace";
import { notifySync } from "./sync";

export type EntryType = "calendar" | "career" | "ideas" | "games";
export const stages = [
  "Saved",
  "Applied",
  "Interview",
  "Offer",
  "Closed",
] as const;
export type Entry = {
  id: number;
  title: string;
  details: string;
  day?: string | null;
  starts_at?: string | null;
  stage?: (typeof stages)[number] | null;
  created_at?: string;
};
export function useEntries(type: EntryType, enabled = true, summary = false) {
  const { userId } = useOptionalAuth();
  const client = useQueryClient();
  const day = dateKey();
  const key =
    type === "games"
      ? gameKey(userId, day)
      : [
          type,
          userId,
          summary && type === "calendar" ? day : "all",
          summary ? "summary" : "full",
        ];
  const table = "workspace_entries";
  const query = useQuery<Entry[]>({
    queryKey: key,
    enabled: enabled && !!userId,
    queryFn: async () => {
      let request = supabase
        .from(table)
        .select(summary ? "id,title,day,starts_at,stage,created_at" : "*")
        .eq("user_id", userId)
        .eq("section", type);
      if (type === "games") request = request.eq("day", day);
      if (type === "calendar") {
        request = request.order("day").order("starts_at");
        if (summary) request = request.gte("day", day).limit(40);
      } else request = request.order("id", { ascending: false });
      if (summary && type === "ideas") request = request.limit(3);
      const { data, error } = await request;
      if (error) throw error;
      return data as unknown as Entry[];
    },
  });
  const save = useMutation({
    mutationKey: [type, userId],
    scope: { id: type },
    mutationFn: async ({ item, remove }: { item: Entry; remove?: boolean }) => {
      if (!userId) throw Error("Signed out");
      const row = {
        user_id: userId,
        section: type,
        title: item.title,
        details: item.details,
        starts_at: item.starts_at,
        day: item.day,
        stage: item.stage,
      };
      const request = remove
        ? supabase.from(table).delete().eq("id", item.id)
        : item.id > 0
          ? supabase.from(table).update(row).eq("id", item.id)
          : supabase.from(table).insert(row);
      const { data, error } = await request.select("id").single();
      if (error) throw error;
      return data.id as number;
    },
    onSuccess: (id, { item, remove }) => {
      if (!remove && item.id < 0)
        client.setQueryData<Entry[]>(key, (rows) =>
          rows?.map((row) => (row.id === item.id ? { ...row, id } : row)),
        );
      notifySync(userId, type);
    },
    onMutate: async ({ item, remove }) => {
      await client.cancelQueries({ queryKey: key });
      const before = client.getQueryData<Entry[]>(key);
      if (before)
        client.setQueryData(
          key,
          remove
            ? before.filter((e) => e.id !== item.id)
            : item.id > 0
              ? before.map((e) => (e.id === item.id ? item : e))
              : [item, ...before],
        );
      return before;
    },
    onError: (_err, _change, before) => {
      if (before) client.setQueryData(key, before);
      toast.error("Couldn’t save changes. Please try again.");
    },
    onSettled: () => {
      void client.invalidateQueries({ queryKey: [type, userId] });
    },
  });
  return { query, save, items: query.data ?? [] };
}
