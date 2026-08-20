import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  Appearance,
  DEFAULT_APPEARANCE,
  appearanceFromRow,
  appearanceToRow,
  applyAppearance,
  loadAppearance,
  saveAppearance,
} from "@/lib/appearance";
import { supabase } from "@/lib/supabaseClient";
import { patchUserCache, readUserCache, syncUserFromServer } from "@/lib/userCache";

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

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [appearance, setAppearanceState] = useState<Appearance>({
    ...DEFAULT_APPEARANCE,
  });
  const userIdRef = useRef<string | null>(null);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const persistRemote = useCallback(async (next: Appearance) => {
    const uid = userIdRef.current;
    if (!uid) return;
    const row = appearanceToRow(next);
    await supabase.from("users").update(row).eq("user_id", uid);
    patchUserCache(uid, row);
  }, []);

  const applyLocal = useCallback((next: Appearance) => {
    saveAppearance(next);
    applyAppearance(next);
    setAppearanceState(next);
  }, []);

  const queueRemoteSave = useCallback(
    (next: Appearance) => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      saveTimerRef.current = setTimeout(() => {
        void persistRemote(next);
      }, 400);
    },
    [persistRemote]
  );

  useEffect(() => {
    const loaded = loadAppearance();
    setAppearanceState(loaded);
    applyAppearance(loaded);

    async function hydrateFromUser(userId: string) {
      userIdRef.current = userId;

      const cached = readUserCache(userId);
      if (
        cached &&
        (cached.color ||
          cached.text ||
          cached.accent ||
          cached.boxes ||
          cached.mobile != null ||
          cached.desktop != null)
      ) {
        applyLocal(
          appearanceFromRow({
            color: cached.color,
            text: cached.text,
            accent: cached.accent,
            boxes: cached.boxes,
            mobile: cached.mobile,
            desktop: cached.desktop,
          })
        );
        return;
      }

      let data:
        | {
            color: string | null;
            text: string | null;
            accent: string | null;
            boxes: string | null;
            mobile: boolean | null;
            desktop: boolean | null;
          }
        | null = null;

      try {
        const snap = await syncUserFromServer(userId);
        data = {
          color: snap.color,
          text: snap.text,
          accent: snap.accent,
          boxes: snap.boxes,
          mobile: snap.mobile,
          desktop: snap.desktop,
        };
      } catch {
        const res = await supabase
          .from("users")
          .select("color,text,accent,boxes,mobile,desktop")
          .eq("user_id", userId)
          .maybeSingle();
        data = res.data;
      }

      if (!data) return;
      const hasAny =
        data.color ||
        data.text ||
        data.accent ||
        data.boxes ||
        data.mobile != null ||
        data.desktop != null;
      if (!hasAny) {
        await supabase
          .from("users")
          .update(appearanceToRow(loaded))
          .eq("user_id", userId);
        patchUserCache(userId, appearanceToRow(loaded));
        return;
      }
      const fromDb = appearanceFromRow(data);
      applyLocal(fromDb);
      patchUserCache(userId, {
        color: data.color,
        text: data.text,
        accent: data.accent,
        boxes: data.boxes,
        mobile: data.mobile,
        desktop: data.desktop,
      });
    }

    void (async () => {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (session?.user?.id) await hydrateFromUser(session.user.id);
    })();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!session?.user?.id) {
        userIdRef.current = null;
        return;
      }
      void hydrateFromUser(session.user.id);
    });

    return () => {
      subscription.unsubscribe();
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, [applyLocal]);

  const setAppearance = useCallback(
    (next: Partial<Appearance>) => {
      setAppearanceState((prev) => {
        const merged = { ...prev, ...next };
        saveAppearance(merged);
        applyAppearance(merged);
        queueRemoteSave(merged);
        return merged;
      });
    },
    [queueRemoteSave]
  );

  const resetAppearance = useCallback(() => {
    const defaults = { ...DEFAULT_APPEARANCE };
    applyLocal(defaults);
    queueRemoteSave(defaults);
  }, [applyLocal, queueRemoteSave]);

  const value = useMemo(
    () => ({ appearance, setAppearance, resetAppearance }),
    [appearance, setAppearance, resetAppearance]
  );

  return (
    <AppearanceContext.Provider value={value}>
      {children}
    </AppearanceContext.Provider>
  );
}

export function useAppearance() {
  return useContext(AppearanceContext);
}
