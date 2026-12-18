import { useEffect } from "react";
import type { QueryClient } from "@tanstack/react-query";

export const SYNC_CHANNEL = "homebase-sync";
export const SYNC_INTERVAL_MS = 15_000;
export const SYNCABLE_SECTIONS = new Set([
  "todos",
  "appearance",
  "ideas",
  "goals",
  "games",
  "calendar",
  "career",
  "profile",
]);

type SyncMessage = {
  owner: string;
  section: string;
};

let sharedChannel: BroadcastChannel | null = null;
function getChannel(): BroadcastChannel | null {
  if (typeof window === "undefined" || typeof BroadcastChannel === "undefined") {
    return null;
  }
  if (!sharedChannel) {
    sharedChannel = new BroadcastChannel(SYNC_CHANNEL);
  }
  return sharedChannel;
}

export function shouldSyncQuery(
  queryKey: readonly unknown[],
  owner: string,
  isSectionMutating: (section: string) => boolean,
): boolean {
  const section = String(queryKey[0] ?? "");
  const queryOwner = queryKey[1];
  if (queryOwner !== owner) return false;
  if (!SYNCABLE_SECTIONS.has(section)) return false;
  if (isSectionMutating(section)) return false;
  return true;
}

export function notifySync(owner: string | null | undefined, section: string) {
  if (!owner || !SYNCABLE_SECTIONS.has(section)) return;
  try {
    getChannel()?.postMessage({ owner, section } satisfies SyncMessage);
  } catch {
    /* channel closed or unavailable */
  }
}

export function useCrossDeviceSync(client: QueryClient, owner: string) {
  useEffect(() => {
    if (!owner || owner === "guest") return;

    const refreshActive = (onlySection?: string) => {
      if (
        typeof document !== "undefined" &&
        document.visibilityState !== "visible"
      ) {
        return;
      }
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        return;
      }
      void client.refetchQueries({
        type: "active",
        predicate: (query) => {
          const section = String(query.queryKey[0] ?? "");
          if (onlySection && section !== onlySection) return false;
          return shouldSyncQuery(
            query.queryKey,
            owner,
            (s) => client.isMutating({ mutationKey: [s] }) > 0,
          );
        },
      });
    };

    const channel =
      typeof BroadcastChannel === "undefined"
        ? null
        : new BroadcastChannel(SYNC_CHANNEL);
    if (channel) {
      channel.onmessage = (event: MessageEvent<SyncMessage>) => {
        const msg = event.data;
        if (msg && msg.owner === owner && typeof msg.section === "string") {
          refreshActive(msg.section);
        }
      };
    }

    const onVisibility = () => {
      if (document.visibilityState === "visible") refreshActive();
    };
    const onFocus = () => refreshActive();
    const onOnline = () => refreshActive();

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("focus", onFocus);
    window.addEventListener("online", onOnline);

    const timer = window.setInterval(() => refreshActive(), SYNC_INTERVAL_MS);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("online", onOnline);
      channel?.close();
    };
  }, [client, owner]);
}
