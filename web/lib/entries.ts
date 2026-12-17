import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "./supabaseClient";
import { useOptionalAuth } from "./auth";
import { gameKey } from "./useGameCheck";
import { dateKey } from "./workspace";

export type EntryType = "calendar" | "career" | "ideas" | "games" | "goals";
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
  target?: number;
  current?: number;
  year?: number;
  created_at?: string;
};
export const games = [
  ["Wordle", "https://www.nytimes.com/games/wordle/index.html"],
  ["Connections", "https://www.nytimes.com/games/connections"],
  ["Strands", "https://www.nytimes.com/games/strands"],
  ["Mini Crossword", "https://www.nytimes.com/crosswords/game/mini"],
  ["TimeGuessr", "https://timeguessr.com/play?mode=daily"],
  ["Perceptle", "https://perceptle.com/"],
  ["Size It Up", "https://magnitudle.com/size-it-up"],
  ["Krillion", "https://krillion.io/"],
  ["Minute Cryptic", "https://www.minute-cryptic.com/daily-cryptic"],
] as const;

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
  const table = type === "goals" ? "goals" : "workspace_entries";
  const query = useQuery<Entry[]>({
    queryKey: key,
    enabled: enabled && !!userId,
    queryFn: async () => {
      if (type === "goals") {
        const { data, error } = await supabase
          .from(table)
          .select("*")
          .eq("user_id", userId)
          .order("id", { ascending: false });
        if (error) throw error;
        return data.map((g) => ({
          id: g.id,
          title: g.goal_title,
          details: "",
          year: g.year,
          target: g.goal_num_val || 1,
          current: g.hit ? g.goal_num_val || 1 : g.curr_num_value || 0,
        }));
      }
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
      const hit = (item.current ?? 0) >= (item.target ?? 1);
      const row: Record<string, unknown> =
        type === "goals"
          ? {
              user_id: userId,
              goal_title: item.title,
              year: item.year,
              curr_num_value: item.current,
              goal_num_val: item.target,
              hit,
              date_hit: hit ? day : null,
            }
          : {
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
      const { error } = await request.select("id").single();
      if (error) throw error;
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
