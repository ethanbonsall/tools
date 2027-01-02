import "@/lib/queryTimers";
import { useEffect, useState, type ReactNode } from "react";
import { accountPersister, lowRisk, maxAge, persistable, removeLegacyCaches, wipeStorage } from "@/lib/appCache";
import { useCrossDeviceSync } from "@/lib/sync";
import { changeAccount, request } from "@/lib/supabaseClient";
import { SessionUser, type Account } from "@/lib/auth";
import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import { Toaster, toast } from "sonner";
import { ThemeProvider } from "@/context/themecontext";
import { ErrorBoundary } from "@/components/homebase/ErrorBoundary";
import "@/styles/globals.css";
import { QueryClient, useQuery, QueryCache } from "@tanstack/react-query";
import Router from "next/router";
import type { AppProps } from "next/app";
import { Analytics } from "@vercel/analytics/react";
import "@fontsource-variable/inter";
import "@/styles/homebase.css";
import "@/styles/tasks.css";
import AppNav from "@/components/tools/AppNav";

function ScopedData({ id, children }: { id: string; children: ReactNode }) {
  const [client] = useState(() => {
    const instance = new QueryClient({
      queryCache: new QueryCache({
        onError: (_error, query) => {
          if (query.state.data === undefined) {
            toast.error("Couldn’t load data. Please try again.");
          }
        },
      }),
      defaultOptions: {
        queries: {
          staleTime: 30_000,
          gcTime: Infinity,
          retry: 1,
          refetchOnWindowFocus: true,
          refetchOnReconnect: true,
        },
      },
    });
    for (const section of lowRisk) {
      // Serve IndexedDB cache instantly while always revalidating fresh server state.
      instance.setQueryDefaults([section], {
        staleTime: 15_000,
        gcTime: typeof window === "undefined" ? Infinity : maxAge,
        refetchOnMount: "always",
        refetchOnWindowFocus: true,
        refetchOnReconnect: true,
      });
    }
    return instance;
  });
  const [persister] = useState(() => accountPersister(id));
  useCrossDeviceSync(client, id);
  useEffect(() => {
    const clear = () => client.clear();
    window.addEventListener("hb-clear", clear);
    return () => {
      window.removeEventListener("hb-clear", clear);
      client.clear();
    };
  }, [client]);
  return (
    <PersistQueryClientProvider client={client} persistOptions={{
      persister, maxAge, buster: "2", dehydrateOptions: {
        shouldDehydrateQuery: q => persistable(q, id) && !client.isMutating({ mutationKey: [q.queryKey[0]] }),
        shouldDehydrateMutation: () => false,
      },
    }}>
      {children}
    </PersistQueryClientProvider>
  );
}

function Session({ Component, pageProps }: AppProps) {
  const [leaving, setLeaving] = useState(false);
  const [sessions] = useState(() => new QueryClient());
  const { data: user, isError, refetch } = useQuery<Account | null>({
    queryKey: ["session"],
    enabled: !leaving,
    queryFn: async ({ signal }) => {
      const response = await request({ action: "session" }, signal);
      if (response.status === 401) {
        window.dispatchEvent(new Event("hb-clear"));
        return null;
      }
      if (!response.ok) throw new Error("Session unavailable");
      const { user } = await response.json();
      changeAccount(user.id);
      return user;
    },
    retry: 1, staleTime: 30000, refetchInterval: 12 * 60000,
  }, sessions);
  useEffect(() => {
    removeLegacyCaches();
    const channel = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel("homebase-auth");
    const reset = () => {
      changeAccount(null);
      window.dispatchEvent(new Event("hb-clear"));
      void sessions.cancelQueries();
      sessions.setQueryData(["session"], null);
      void wipeStorage();
    };
    const expire = () => { reset(); channel?.postMessage("logout"); };
    const beginExit = () => {
      setLeaving(true);
      expire();
    };
    const failedExit = () => setLeaving(false);
    const leave = () => {
      // Deletion completes in one step. Logout starts clearing data immediately.
      if (sessions.getQueryData(["session"]) !== null) beginExit();
      void Router.replace("/")
        .catch(() => window.location.replace("/"))
        .finally(() => setLeaving(false));
    };
    const login = () => { void refetch(); channel?.postMessage("login"); };
    if (channel) channel.onmessage = ({ data }) => {
      reset();
      if (data === "login") void refetch();
    };
    window.addEventListener("hb-expired", expire);
    window.addEventListener("hb-signing-out", beginExit);
    window.addEventListener("hb-sign-out-failed", failedExit);
    window.addEventListener("hb-signed-out", leave);
    window.addEventListener("hb-login", login);
    return () => {
      channel?.close();
      window.removeEventListener("hb-expired", expire);
      window.removeEventListener("hb-signing-out", beginExit);
      window.removeEventListener("hb-sign-out-failed", failedExit);
      window.removeEventListener("hb-signed-out", leave);
      window.removeEventListener("hb-login", login);
    };
  }, [sessions, refetch]);
  useEffect(() => {
    if (user === null) {
      changeAccount(null);
      void wipeStorage();
    }
  }, [user]);

  if (isError && user === undefined) return <button onClick={() => refetch()}>Retry connection</button>;
  return (
    <ErrorBoundary>
      <SessionUser.Provider value={leaving ? undefined : user}>
        <ScopedData key={user?.id ?? "guest"} id={user?.id ?? "guest"}>
          <ThemeProvider userId={user?.id}>
            <div className="font-body">
              <Analytics />
              <AppNav><Component {...pageProps} /></AppNav>
            </div>
          </ThemeProvider>
        </ScopedData>
        <Toaster duration={3500} />
      </SessionUser.Provider>
    </ErrorBoundary>
  );
}

export default Session;
