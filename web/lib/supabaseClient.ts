import { PostgrestClient } from "@supabase/postgrest-js";

let reads = new AbortController();
let owner: string | null = null;
export function changeAccount(id: string | null) {
  if (owner === id) return;
  reads.abort();
  reads = new AbortController();
  owner = id;
}

export function request(payload: object, signal?: AbortSignal) {
  return fetch("/api/session", {
    method: "POST", credentials: "same-origin", cache: "no-store", signal,
    headers: { "Content-Type": "application/json", "X-Homebase": "1" },
    body: JSON.stringify(payload),
  });
}

// Use the typed PostgREST query builder only. The browser never handles a JWT.
export const supabase = new PostgrestClient("https://homebase.invalid/rest/v1", {
    async fetch(input, init) {
      const url = new URL(input instanceof Request ? input.url : input);
      const headers = new Headers(init?.headers);
      const method = init?.method ?? "GET";
      const signal = method === "GET" ? reads.signal : undefined;
      const response = await request({
        action: "data", owner, table: url.pathname.slice("/rest/v1/".length),
        query: url.search, method, body: init?.body, prefer: headers.get("prefer"),
        single: headers.get("accept") === "application/vnd.pgrst.object+json",
      }, signal);
      if (response.status === 401) window.dispatchEvent(new Event("hb-expired"));
      return response;
    },
});
