import { createContext, useContext, useEffect } from "react";
import { useRouter } from "next/router";
import { request } from "./supabaseClient";

export type Account = { id: string; email?: string; username?: string };
export const SessionUser = createContext<Account | null | undefined>(undefined);

export function useOptionalAuth() {
  const user = useContext(SessionUser);
  return { user: user ?? null, loading: user === undefined, userId: user?.id ?? null };
}

export function useRequireAuth() {
  const router = useRouter();
  const auth = useOptionalAuth();
  const { user, loading } = auth;
  useEffect(() => {
    if (!loading && !user) void router.replace("/login");
  }, [loading, router, user]);
  return { ...auth, loading: loading || !user };
}

export async function authenticate(payload: object) {
  try {
    const response = await request(payload);
    if (!response.ok) return { error: true, status: response.status };
    const data = await response.json();
    if (data.user) window.dispatchEvent(new Event("hb-login"));
    return { confirmation: data.confirmation };
  } catch { return { error: true }; }
}

export async function signOut() {
  window.dispatchEvent(new Event("hb-expired"));
  try {
    const response = await request({ action: "logout" });
    return { error: !response.ok && response.status !== 401 };
  } catch { return { error: true }; }
}
