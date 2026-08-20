import { USER_CACHE_PREFIX } from "@/lib/appCache";
import { supabase } from "@/lib/supabaseClient";

export type UserSnapshot = {
  userId: string;
  updatedAt: number;
  username: string | null;
  email: string | null;
  color: string | null;
  text: string | null;
  accent: string | null;
  boxes: string | null;
  mobile: boolean | null;
  desktop: boolean | null;
};

function userKey(userId: string) {
  return `${USER_CACHE_PREFIX}${userId}`;
}

export function readUserCache(userId: string): UserSnapshot | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(userKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as UserSnapshot;
    if (!parsed || parsed.userId !== userId) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function writeUserCache(snap: UserSnapshot) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(
      userKey(snap.userId),
      JSON.stringify({ ...snap, updatedAt: Date.now() })
    );
  } catch {
    /* quota / private mode */
  }
}

export function emptyUserSnapshot(userId: string): UserSnapshot {
  return {
    userId,
    updatedAt: 0,
    username: null,
    email: null,
    color: null,
    text: null,
    accent: null,
    boxes: null,
    mobile: null,
    desktop: null,
  };
}

export async function fetchUserSnapshot(
  userId: string
): Promise<UserSnapshot> {
  const { data, error } = await supabase
    .from("users")
    .select("username,email,color,text,accent,boxes,mobile,desktop")
    .eq("user_id", userId)
    .maybeSingle();

  if (error) throw error;

  return {
    userId,
    updatedAt: Date.now(),
    username: data?.username ?? null,
    email: data?.email ?? null,
    color: data?.color ?? null,
    text: data?.text ?? null,
    accent: data?.accent ?? null,
    boxes: data?.boxes ?? null,
    mobile: data?.mobile ?? null,
    desktop: data?.desktop ?? null,
  };
}

export async function syncUserFromServer(
  userId: string
): Promise<UserSnapshot> {
  const snap = await fetchUserSnapshot(userId);
  writeUserCache(snap);
  return snap;
}

export function patchUserCache(
  userId: string,
  patch: Partial<Omit<UserSnapshot, "userId" | "updatedAt">>
) {
  const prev = readUserCache(userId) ?? emptyUserSnapshot(userId);
  writeUserCache({
    ...prev,
    ...patch,
    userId,
    updatedAt: Date.now(),
  });
}
