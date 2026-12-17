import {
  createContext,
  useContext,
  useEffect,
  type ReactNode,
} from "react";
import {
  Appearance,
  DEFAULT_APPEARANCE,
  appearanceFromRow,
  appearanceToRow,
  applyAppearance,
} from "@/lib/appearance";
import { supabase } from "@/lib/supabaseClient";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useOptionalAuth } from "@/lib/auth";

type AppearanceContextValue = {
  appearance: Appearance;
  setAppearance: (next: Partial<Appearance>) => void;
  resetAppearance: () => void;
};

const AppearanceContext = createContext<AppearanceContextValue>({
  appearance: { ...DEFAULT_APPEARANCE },
  setAppearance: () => {},
  resetAppearance: () => {},
});

export function ThemeProvider({ children, userId }: { children: ReactNode; userId?: string }) {
  const { user } = useOptionalAuth();
  const client = useQueryClient();
  const key = ["appearance", userId];
  const { data: appearance = DEFAULT_APPEARANCE } = useQuery({
    queryKey: key, enabled: !!userId,
    queryFn: async () => {
      const { data, error } = await supabase.from("users")
        .select("color,text,accent,boxes,mobile,desktop").eq("user_id", userId).maybeSingle();
      if (error) throw error;
      if (!data) {
        const result = await supabase.from("users").upsert({
          user_id: userId, username: user?.username ?? null, email: user?.email,
        }, { onConflict: "user_id", ignoreDuplicates: true });
        if (result.error) throw result.error;
      }
      return appearanceFromRow(data);
    },
  });
  useEffect(() => { applyAppearance(appearance); }, [appearance]);
  const save = useMutation({
    mutationKey: ["appearance", userId], scope: { id: "appearance" },
    mutationFn: async (next: Appearance) => {
      const { error } = await supabase.from("users").upsert(
        { user_id: userId, ...appearanceToRow(next) }, { onConflict: "user_id" });
      if (error) throw error;
    },
    onMutate: async (next) => {
      await client.cancelQueries({ queryKey: key });
      const before = client.getQueryData<Appearance>(key) ?? DEFAULT_APPEARANCE;
      client.setQueryData(key, next);
      return before;
    },
    onError: (_error, _value, previous) => {
      client.setQueryData(key, previous);
      toast.error("Couldn’t save preferences. Please try again.");
    },
    onSettled: () => {
      if (client.isMutating({ mutationKey: key }) === 1) void client.invalidateQueries({ queryKey: key });
    },
  });
  const value = {
    appearance,
    setAppearance: (patch: Partial<Appearance>) => save.mutate({ ...appearance, ...patch }),
    resetAppearance: () => save.mutate(DEFAULT_APPEARANCE),
  };

  return (
    <AppearanceContext.Provider value={value}>
      {children}
    </AppearanceContext.Provider>
  );
}

export function useAppearance() {
  return useContext(AppearanceContext);
}
