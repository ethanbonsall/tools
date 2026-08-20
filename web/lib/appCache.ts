export const FINANCE_CACHE_PREFIX = "ethans-tools-finance:";
export const TODOS_CACHE_PREFIX = "ethans-tools-todos:";
export const HEALTH_CACHE_PREFIX = "ethans-tools-health:";
export const USER_CACHE_PREFIX = "ethans-tools-user:";

export const APP_CACHE_PREFIXES = [
  FINANCE_CACHE_PREFIX,
  TODOS_CACHE_PREFIX,
  HEALTH_CACHE_PREFIX,
  USER_CACHE_PREFIX,
] as const;

/** Clear all known app local caches (call on logout). */
export function clearAllAppCaches() {
  if (typeof window === "undefined") return;
  try {
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k) continue;
      if (APP_CACHE_PREFIXES.some((p) => k.startsWith(p))) keys.push(k);
    }
    keys.forEach((k) => localStorage.removeItem(k));
  } catch {
    /* ignore */
  }
}
