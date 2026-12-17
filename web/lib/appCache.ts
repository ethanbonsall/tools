import { createStore, clear, del, get, set } from "idb-keyval";
import type { PersistedClient, Persister } from "@tanstack/react-query-persist-client";
import type { Query } from "@tanstack/react-query";

export const day = 86400000;
export const lowRisk = ["todos", "appearance", "ideas", "goals", "games"];
export const maxAge = 30 * day;
const storage = () => createStore("homebase", "queries");

export function persistable(query: Pick<Query, "queryKey" | "state">, id: string) {
  const [section, owner] = query.queryKey;
  if (section === "goals" && query.queryKey[3] === "Financial") return false;
  return owner === id && lowRisk.includes(String(section)) &&
    query.state.status === "success" && Date.now() - query.state.dataUpdatedAt < maxAge;
}

let generation = 0;
export function accountPersister(id: string): Persister {
  const epoch = generation;
  return {
    async persistClient(client) {
      if (epoch !== generation) return;
      try { await set(id, client, storage()); } catch { /* memory only */ }
    },
    async restoreClient() {
      try {
        const client = await get<PersistedClient>(id, storage());
        if (!client || epoch !== generation) return;
        client.clientState.mutations = [];
        client.clientState.queries = client.clientState.queries.filter(q =>
          persistable(q as Pick<Query, "queryKey" | "state">, id));
        return client;
      } catch { return; }
    },
    async removeClient() {
      try { await del(id, storage()); } catch { /* storage unavailable */ }
    },
  };
}

export function removeLegacyCaches() {
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const key = localStorage.key(i);
      if (key && /^(ethans-tools-|sb-.*-auth-token)/.test(key)) localStorage.removeItem(key);
    }
  } catch { /* storage disabled */ }
}

export async function wipeStorage() {
  generation++;
  removeLegacyCaches();
  try { await clear(storage()); } catch { /* storage disabled */ }
}
