import { useEffect, useRef } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/router";
import {
  AlertCircle,
  Landmark,
  Plus,
  RefreshCw,
  Unlink,
} from "lucide-react";
import { toast } from "sonner";
import { request } from "@/lib/supabaseClient";
import type { BankOverview } from "@/lib/plaidServer";

type LinkApi = {
  create: (options: {
    token: string;
    receivedRedirectUri?: string;
    onSuccess: (token: string) => void;
    onExit: (error: unknown) => void;
  }) => { open: () => void; destroy: () => void };
};

let loading: Promise<LinkApi> | undefined;
function loadLink() {
  if (!loading)
    loading = new Promise<LinkApi>((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://cdn.plaid.com/link/v2/stable/link-initialize.js";
      const fail = () => {
        loading = undefined;
        script.remove();
        reject(Error("Unable to load Plaid Link."));
      };
      script.onerror = fail;
      script.onload = () => {
        const api = (window as Window & { Plaid?: LinkApi }).Plaid;
        if (api) resolve(api);
        else fail();
      };
      document.head.appendChild(script);
    });
  return loading;
}

async function launch(
  token: string,
  signal: AbortSignal,
  receivedRedirectUri?: string,
) {
  const api = await loadLink();
  signal.throwIfAborted();
  return new Promise<string | null>((resolve, reject) => {
    const close = () => {
      signal.removeEventListener("abort", cancel);
      link.destroy();
    };
    const cancel = () => {
      close();
      resolve(null);
    };
    const link = api.create({
      token,
      receivedRedirectUri,
      onSuccess(value) {
        close();
        resolve(value || "");
      },
      onExit(error) {
        close();
        if (error) reject(Error("Plaid couldn’t complete the connection."));
        else resolve(null);
      },
    });
    signal.addEventListener("abort", cancel, { once: true });
    link.open();
  });
}

async function send<T>(
  owner: string,
  action: string,
  fields: object = {},
  signal?: AbortSignal,
): Promise<T> {
  const post = () =>
    fetch("/api/plaid", {
      method: "POST",
      cache: "no-store",
      signal,
      headers: { "Content-Type": "application/json", "X-Homebase": "1" },
      body: JSON.stringify({ owner, action, ...fields }),
    });
  let response = await post();
  if (
    response.status === 401 &&
    (await request({ action: "session" }, signal)).ok
  )
    response = await post();
  if (!response.ok)
    throw Error(
      response.status === 409
        ? "That institution is already connected."
        : "Bank request failed. Please try again.",
    );
  return response.json();
}

function money(value: number, currency: string) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(
    value,
  );
}

export function usePlaidSnapshot(owner: string | null) {
  return useQuery({
    queryKey: ["banks", owner],
    enabled: !!owner,
    queryFn: ({ signal }) => send<BankOverview>(owner!, "snapshot", {}, signal),
    staleTime: 300000,
    gcTime: Infinity,
    retry: 1,
  });
}

type Action = { kind: "start" | "resume" | "disconnect"; id?: string };

export default function BankConnections({
  owner,
  onOAuthResume,
}: {
  owner: string;
  onOAuthResume?: () => void;
}) {
  const client = useQueryClient();
  const router = useRouter();
  const key = ["banks", owner];
  const snapshot = usePlaidSnapshot(owner);
  const active = useRef<AbortController | null>(null);

  const { mutate, isPending } = useMutation({
    gcTime: 0,
    mutationFn: async ({ kind, id }: Action) => {
      if (kind === "disconnect") {
        await send(owner, kind, { id });
        return "Disconnected";
      }
      const controller = new AbortController();
      active.current = controller;
      const uri = kind === "resume" ? window.location.href : undefined;
      const { token } = await send<{ token: string }>(
        owner,
        kind,
        { id },
        controller.signal,
      );
      const publicToken = await launch(token, controller.signal, uri);
      if (publicToken === null) return;
      await send(owner, "finish", { publicToken });
      return "Bank connected";
    },
    onSuccess: async (message, action) => {
      if (!message) return;
      if (action.kind === "disconnect")
        client.setQueryData<BankOverview>(
          key,
          (old) =>
            old && {
              ...old,
              banks: old.banks.filter((b) => b.id !== action.id),
            },
        );
      toast.success(message);
      await client.invalidateQueries({ queryKey: key });
    },
    onError: (error) => {
      if (error.name !== "AbortError") toast.error(error.message);
    },
    onSettled: (_, __, action) => {
      if (action.kind === "resume" && window.location.pathname === "/finances")
        void router.replace("/finances", undefined, { shallow: true });
    },
  });

  const resumed = useRef(false);
  useEffect(() => {
    if (!router.isReady) return;
    const timer = setTimeout(() => {
      if (
        !resumed.current &&
        new URLSearchParams(location.search).has("oauth_state_id")
      ) {
        resumed.current = true;
        onOAuthResume?.();
        mutate({ kind: "resume" });
      }
    }, 0);
    return () => {
      clearTimeout(timer);
      active.current?.abort();
    };
  }, [mutate, onOAuthResume, router.isReady]);

  const data = snapshot.data;
  return (
    <section className="panel space-y-4 p-5 text-sm tabular-nums">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-semibold">
            <Landmark size={17} />
            Plaid Bank Connections
            {data?.mode === "sandbox" && (
              <span className="rounded-full border border-line px-2 py-0.5 text-[11px] font-medium text-muted">
                Sandbox
              </span>
            )}
          </h2>
          <p className="mt-0.5 text-xs text-muted">
            {data?.mode === "disabled"
              ? "Plaid bank linking isn’t enabled for this account."
              : "Live balances and up to 100 recent transactions per institution."}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label="Refresh linked accounts"
            className="hb-secondary"
            disabled={snapshot.isFetching || isPending}
            onClick={() => void snapshot.refetch()}
          >
            <RefreshCw
              className={snapshot.isFetching ? "animate-spin" : ""}
              size={14}
            />
            Refresh
          </button>
          {data && data.mode !== "disabled" && (
            <button
              type="button"
              className="hb-primary"
              disabled={isPending}
              onClick={() => mutate({ kind: "start" })}
            >
              <Plus size={15} />
              Connect bank
            </button>
          )}
        </div>
      </div>

      {snapshot.isPending ? (
        <div
          className="h-16 animate-pulse rounded-xl bg-line/60"
          aria-label="Loading banks"
        />
      ) : snapshot.isError ? (
        <p role="alert" className="text-xs text-red-400">
          Couldn’t refresh linked accounts. Try refreshing again.
        </p>
      ) : data && data.banks.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line px-4 py-6 text-center text-xs text-muted">
          No institutions connected yet. Click Connect bank to link checking,
          savings, or credit accounts via Plaid.
        </div>
      ) : (
        <div className="space-y-3">
          {data?.banks.map((bank) => (
            <article
              key={bank.id}
              className="rounded-xl border border-line bg-paper/55 p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <h3 className="font-semibold">{bank.name}</h3>
                  {bank.status === "preparing" && (
                    <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] text-amber-300">
                      Syncing history
                    </span>
                  )}
                  {bank.status === "offline" && (
                    <span className="flex items-center gap-1 rounded-full bg-red-500/15 px-2 py-0.5 text-[11px] text-red-300">
                      <AlertCircle size={12} /> Offline
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {bank.status === "login" && (
                    <button
                      type="button"
                      className="hb-primary"
                      disabled={isPending}
                      onClick={() => mutate({ kind: "start", id: bank.id })}
                    >
                      Reconnect
                    </button>
                  )}
                  <button
                    type="button"
                    className="inline-flex items-center gap-1 rounded-full border border-line px-3 py-1 text-xs text-muted transition hover:border-red-400/40 hover:text-red-300"
                    disabled={isPending}
                    onClick={() => {
                      if (
                        window.confirm(
                          `Disconnect ${bank.name} from Homebase?`,
                        )
                      )
                        mutate({ kind: "disconnect", id: bank.id });
                    }}
                  >
                    <Unlink size={12} />
                    Disconnect
                  </button>
                </div>
              </div>
              {bank.accounts.length > 0 && (
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  {bank.accounts.map((a, i) => (
                    <div
                      key={i}
                      className="flex items-center justify-between rounded-lg border border-line/80 bg-surface/60 px-3 py-2 text-xs"
                    >
                      <span className="truncate font-medium">
                        {a.name}{" "}
                        {a.mask && (
                          <span className="text-muted">••{a.mask}</span>
                        )}
                      </span>
                      <span className="shrink-0 font-semibold tabular-nums">
                        {a.kind === "credit" || a.kind === "loan"
                          ? "Owed "
                          : ""}
                        {a.balance === null
                          ? "—"
                          : money(a.balance, a.currency)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
