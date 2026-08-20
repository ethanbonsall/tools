import { syncFinanceFromServer } from "@/lib/financeCache";
import { syncHealthFromServer } from "@/lib/healthCache";
import { syncTodosFromServer } from "@/lib/todoCache";
import { syncUserFromServer } from "@/lib/userCache";

/**
 * Prefetch finance, todos, health, and user into localStorage.
 * Call after login; pages paint from cache and soft-sync in the background.
 */
export async function warmAppCaches(userId: string): Promise<void> {
  await Promise.allSettled([
    syncFinanceFromServer(userId),
    syncTodosFromServer(userId),
    syncHealthFromServer(userId),
    syncUserFromServer(userId),
  ]);
}
