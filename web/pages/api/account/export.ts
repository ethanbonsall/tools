import type { NextApiRequest, NextApiResponse } from "next";
import { requireApiSession } from "@/lib/serverAuth";

const USER_TABLES = [
  "users",
  "todos",
  "goals",
  "goal_progress",
  "workspace_entries",
  "accounts",
  "finance_profiles",
  "finance_plans",
  "transactions",
  "recurring_rules",
  "health_profiles",
  "health_daily_logs",
  "health_meals",
  "health_meal_items",
  "health_exercises",
  "health_weight_goals",
  "career_profiles",
  "career_applications",
  "career_discovery",
  "career_shortlists",
  "career_daily_resumes",
  "career_swelist",
  "career_mail_links",
  "career_mail_events",
  "career_documents",
] as const;

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  const user = await requireApiSession(req, res);
  if (!user) return;
  const jwt = req.cookies["__Host-hb-access"];
  if (!jwt) return res.status(401).json({ error: "Sign in required" });

  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const apikey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!base || !apikey) return res.status(503).json({ error: "Unavailable" });

  const headers = {
    apikey,
    Authorization: "Bearer " + jwt,
    Accept: "application/json",
  };

  async function readTable(table: string, select = "*"): Promise<unknown[]> {
    const url = new URL("/rest/v1/" + table, base);
    url.searchParams.set("select", select);
    url.searchParams.set("user_id", "eq." + user!.id);
    const resp = await fetch(url, {
      method: "GET",
      headers,
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(12000),
    });
    if (!resp.ok) return [];
    const data = (await resp.json()) as unknown;
    return Array.isArray(data) ? data : [];
  }

  try {
    const entries = await Promise.all(
      USER_TABLES.map(async (table) => [
        table,
        table === "career_mail_links"
          ? await readTable(
              table,
              "user_id,draft_followups,last_sync_at,created_at",
            )
          : await readTable(table),
      ]),
    );
    // Export only provider names for secrets—never encrypted envelopes or tokens.
    const [credentials, plaidConnections] = await Promise.all([
      readTable("user_credentials", "provider,updated_at"),
      readTable("plaid_connections", "id,environment"),
    ]);

    const payload = {
      exportedAt: new Date().toISOString(),
      account: { id: user.id, email: user.email ?? null },
      data: Object.fromEntries(entries),
      connectedIntegrations: {
        apiKeys: credentials,
        plaidConnections,
      },
      note: "Secret API keys, Plaid access tokens, and encrypted envelopes are intentionally excluded. Downloaded PDF transcript files are available individually in Career → Experience Bank.",
    };

    const stamp = new Date().toISOString().slice(0, 10);
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="homebase-export-${stamp}.json"`,
    );
    return res.status(200).send(JSON.stringify(payload, null, 2));
  } catch {
    return res.status(503).json({ error: "Could not export account data." });
  }
}
