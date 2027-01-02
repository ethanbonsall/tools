import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import {
  Appearance,
  DEFAULT_APPEARANCE,
  SurfaceStyle,
  appearanceFromRow,
  appearanceToRow,
  applyAppearance,
} from "@/lib/appearance";
import { supabase } from "@/lib/supabaseClient";
import { notifySync } from "@/lib/sync";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useOptionalAuth } from "@/lib/auth";

type AppearanceContextValue = {
  appearance: Appearance;
  loaded: boolean;
  setAppearance: (next: Partial<Appearance>) => void;
  resetAppearance: () => void;
};

export function readStyleCookie(): SurfaceStyle | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie.match(/(?:^|;\s*)hb-style=(minimal|glass)(?:;|$)/);
  return match ? (match[1] as SurfaceStyle) : null;
}

function writeStyleCookie(style: SurfaceStyle) {
  if (typeof document === "undefined") return;
  document.cookie = `hb-style=${style}; path=/; max-age=31536000; SameSite=Lax`;
}

const AppearanceContext = createContext<AppearanceContextValue>({
  appearance: { ...DEFAULT_APPEARANCE },
  loaded: false,
  setAppearance: () => {},
  resetAppearance: () => {},
});

function isMissingColumnError(error: { code?: string; message?: string } | null) {
  if (!error) return false;
  return (
    error.code === "42703" ||
    error.code === "PGRST204" ||
    /theme_mode|surface_style|does not exist/i.test(error.message ?? "")
  );
}

export function ThemeProvider({ children, userId }: { children: ReactNode; userId?: string }) {
  const { user } = useOptionalAuth();
  const client = useQueryClient();
  const key = ["appearance", userId];
  const [systemLight, setSystemLight] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(prefers-color-scheme: light)");
    const sync = () => setSystemLight(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  const { data: appearanceRow } = useQuery({
    queryKey: key,
    enabled: !!userId,
    queryFn: async () => {
      let { data, error } = await supabase
        .from("users")
        .select("color,text,accent,boxes,theme_mode,surface_style")
        .eq("user_id", userId)
        .maybeSingle();
      if (isMissingColumnError(error)) {
        ({ data, error } = await supabase
          .from("users")
          .select("color,text,accent,boxes")
          .eq("user_id", userId)
          .maybeSingle());
      }
      if (error) throw error;
      if (!data) {
        const result = await supabase.from("users").upsert(
          { user_id: userId, username: user?.username ?? null, email: user?.email },
          { onConflict: "user_id", ignoreDuplicates: true },
        );
        if (result.error) throw result.error;
      }
      return appearanceFromRow(data);
    },
  });
  const loaded = appearanceRow !== undefined;
  const appearance = appearanceRow ?? DEFAULT_APPEARANCE;

  useEffect(() => {
    if (!loaded) return;
    applyAppearance(appearance, systemLight);
    writeStyleCookie(appearance.style);
  }, [loaded, appearance, systemLight]);

  const save = useMutation({
    mutationKey: ["appearance", userId],
    scope: { id: "appearance" },
    mutationFn: async (next: Appearance) => {
      let { error } = await supabase
        .from("users")
        .upsert({ user_id: userId, ...appearanceToRow(next) }, { onConflict: "user_id" });
      if (isMissingColumnError(error)) {
        ({ error } = await supabase
          .from("users")
          .upsert(
            {
              user_id: userId,
              color: next.background,
              text: next.text,
              accent: next.accent,
              boxes: next.boxes,
            },
            { onConflict: "user_id" },
          ));
      }
      if (error) throw error;
    },
    onMutate: async (next) => {
      await client.cancelQueries({ queryKey: key });
      const before = client.getQueryData<Appearance>(key) ?? DEFAULT_APPEARANCE;
      client.setQueryData(key, next);
      return before;
    },
    onSuccess: () => {
      notifySync(userId, "appearance");
    },
    onError: (_error, _value, previous) => {
      client.setQueryData(key, previous);
      toast.error("Couldn’t save preferences. Please try again.");
    },
    onSettled: () => {
      if (client.isMutating({ mutationKey: key }) === 1) {
        void client.invalidateQueries({ queryKey: key });
      }
    },
  });

  const value = {
    appearance,
    loaded,
    setAppearance: (patch: Partial<Appearance>) => {
      const next = { ...appearance, ...patch };
      if (patch.style) writeStyleCookie(patch.style);
      save.mutate(next);
    },
    resetAppearance: () => {
      writeStyleCookie(DEFAULT_APPEARANCE.style);
      save.mutate(DEFAULT_APPEARANCE);
    },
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
