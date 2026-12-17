import { useQuery } from "@tanstack/react-query";
import { supabase } from "./supabaseClient";
import type { Account } from "./auth";

export function useProfile(user: Account | null) {
  return useQuery({
    queryKey: ["profile", user?.id], enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase.from("users")
        .select("username,email").eq("user_id", user!.id).maybeSingle();
      if (error) throw error;
      return data ?? { username: user?.username, email: user?.email };
    },
  });
}
