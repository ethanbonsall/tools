import { useEffect, useRef } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/router";
import { Landmark, RefreshCw, Plus, FileUp } from "lucide-react";
import { toast } from "sonner";
import { request } from "@/lib/supabaseClient";
import type { BankOverview, BankTransaction } from "@/lib/plaidServer";
import { appleStatement } from "@/lib/appleCard";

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
function Activity({ rows }: { rows: BankTransaction[] }) {
  if (!rows.length) return null;
  return (
    <details className="mt-3 text-sm">
      <summary className="cursor-pointer text-muted">
        Transactions ({rows.length})
      </summary>
      <ul className="mt-2 max-h-96 overflow-auto">
        {rows.map((t, i) => (
          <li
            key={i}
            className="flex justify-between gap-2 border-t border-line py-2"
          >
            <div className="min-w-0 break-words">
              {t.name}
              <div className="text-xs text-muted">
                {t.date} · {t.account}
                {t.pending ? " · Pending" : ""}
              </div>
            </div>
            <span className={t.amount < 0 ? "text-emerald-500" : ""}>
              {money(-t.amount, t.currency)}
            </span>
          </li>
        ))}
      </ul>
    </details>
  );
}

function AppleReview() {
  const input = useRef<HTMLInputElement>(null);
  const review = useMutation({
    gcTime: 0,
    mutationFn: async (file: File) => {
      if (file.size > 2_000_000) throw Error();
      return appleStatement(await file.text());
    },
    onError: () =>
      toast.error("Choose an Apple Card CSV statement under 2 MB."),
  });
  return (
    <div className="border-t border-line pt-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-medium">Apple Card</h3>
          <p className="text-xs text-muted">
            Review a Wallet statement here. Cleared when you leave this page.
          </p>
        </div>
        <input
          ref={input}
          type="file"
          hidden
          accept=".csv,text/csv"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) review.mutate(file);
          }}
        />
        {review.data ? (
          <button className="hb-secondary" onClick={() => review.reset()}>
            Clear statement
          </button>
        ) : (
          <button
            className="hb-secondary"
            disabled={review.isPending}
            onClick={() => input.current?.click()}
          >
            <FileUp size={15} />
            Review CSV
          </button>
        )}
      </div>
      {review.data && <Activity rows={review.data} />}
    </div>
  );
}

type Action = { kind: "start" | "resume" | "disconnect"; id?: string };
export default function BankConnections({ owner }: { owner: string }) {
  const client = useQueryClient();
  const router = useRouter();
  const key = ["banks", owner];
  const snapshot = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => send<BankOverview>(owner, "snapshot", {}, signal),
    staleTime: 300000,
    gcTime: Infinity,
    retry: 1,
  });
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
        mutate({ kind: "resume" });
      }
    }, 0);
    return () => {
      clearTimeout(timer);
      active.current?.abort();
    };
  }, [mutate, router.isReady]);

  const data = snapshot.data;
  return (
    <section className="panel mb-8 space-y-4 p-5 text-sm tabular-nums">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <Landmark size={18} />
          Linked accounts{data?.mode === "sandbox" ? " · Sandbox" : ""}
        </h2>
        <div className="flex gap-2">
          <button
            aria-label="Refresh linked accounts"
            className="hb-secondary"
            disabled={snapshot.isFetching || isPending}
            onClick={() => void snapshot.refetch()}
          >
            <RefreshCw
              className={snapshot.isFetching ? "animate-spin" : ""}
              size={15}
            />
          </button>
          {data && data.mode !== "disabled" && (
            <button
              className="hb-primary"
              disabled={isPending}
              onClick={() => mutate({ kind: "start" })}
            >
              <Plus size={16} />
              Connect bank
            </button>
          )}
        </div>
      </div>
      {snapshot.isPending ? (
        <div
          className="h-14 animate-pulse rounded-lg bg-line"
          aria-label="Loading banks"
        />
      ) : snapshot.isError ? (
        <p role="alert">
          Couldn’t refresh linked accounts. Try refreshing again.
        </p>
      ) : data?.mode === "disabled" ? (
        <p className="text-muted">
          Bank linking isn’t enabled for this account. You can still track
          accounts manually below.
        </p>
      ) : (
        <p className="text-muted">
          Connect one institution at a time in Plaid. Up to 100 transactions per
          bank from the last 30 days. Linked accounts are separate from manual
          totals.
        </p>
      )}
      {data?.banks.map((bank) => (
        <article className="border-t border-line pt-4" key={bank.id}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-semibold">{bank.name}</h3>
            <button
              className="text-xs text-muted hover:underline"
              disabled={isPending}
              onClick={() => {
                if (
                  window.confirm(
                    "Disconnect " +
                      bank.name +
                      " from Homebase? Your manual entries will stay unchanged.",
                  )
                )
                  mutate({ kind: "disconnect", id: bank.id });
              }}
            >
              Disconnect
            </button>
          </div>
          {bank.status === "login" && (
            <button
              className="hb-secondary mt-2"
              disabled={isPending}
              onClick={() => mutate({ kind: "start", id: bank.id })}
            >
              Reconnect
            </button>
          )}
          {bank.status === "preparing" && (
            <p>Transactions are being prepared. Refresh in a few minutes.</p>
          )}
          {bank.status === "offline" && (
            <p>Bank unavailable. Please refresh later.</p>
          )}
          {bank.accounts.map((a, i) => (
            <div key={i} className="mt-2 flex justify-between gap-2">
              <span>
                {a.name} {a.mask && "••" + a.mask}
              </span>
              <span>
                {a.kind === "credit" || a.kind === "loan" ? "Owed " : ""}
                {a.balance === null ? "—" : money(a.balance, a.currency)}
              </span>
            </div>
          ))}
          <Activity rows={bank.transactions} />
        </article>
      ))}
      <AppleReview />
    </section>
  );
}
