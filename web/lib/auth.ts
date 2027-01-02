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

// An intentional exit clears the same local data as expiry, but goes home.
// The session owner keeps protected routes suspended until navigation settles.
export function finishSignOut() {
  window.dispatchEvent(new Event("hb-signed-out"));
}

export async function signOut() {
  window.dispatchEvent(new Event("hb-signing-out"));
  try {
    const response = await request({ action: "logout" });
    if (response.ok || response.status === 401) {
      finishSignOut();
      return { error: false };
    }
  } catch {
    // Do not report a successful logout if revocation could not be verified.
  }
  window.dispatchEvent(new Event("hb-sign-out-failed"));
  return { error: true };
}
