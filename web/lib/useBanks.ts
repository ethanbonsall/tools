import { useQuery } from "@tanstack/react-query";
import type { BankOverview } from "./plaidServer";
import { request } from "./supabaseClient";

export async function send<T>(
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

export function usePlaidSnapshot(owner: string | null, poll = true) {
  return useQuery({
    queryKey: ["banks", owner],
    enabled: !!owner,
    queryFn: ({ signal }) => send<BankOverview>(owner!, "snapshot", {}, signal),
    staleTime: 5 * 60000,
    gcTime: Infinity,
    retry: 1,
    refetchOnWindowFocus: true,
    refetchInterval: !poll
      ? false
      : (q) => {
          const banks = q.state.data?.banks;
          if (q.state.error) return 5 * 60000;
          if (!banks?.length) return false;
          if (banks.some((b) => b.status === "preparing")) return 60000;
          return 15 * 60000;
        },
  });
}
