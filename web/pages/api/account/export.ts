import type { NextApiRequest, NextApiResponse } from "next";
import { requireApiSession } from "@/lib/serverAuth";

const USER_TABLES = [
  "users",
  "todos",
  "discovery_reviews",
  "discovery_requests",
  "expenses",
  "subscriptions",
  "suggestions",
  "health_events",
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
  const user = await requireApiSession(req, res, "export");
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

  res.setHeader("Cache-Control", "private, no-store");
  const keys: Record<string, string> = {
    users: "user_id",
    finance_profiles: "user_id",
    finance_plans: "user_id",
    health_profiles: "user_id",
    career_profiles: "user_id",
    career_discovery: "user_id",
    career_mail_links: "user_id",
    career_daily_resumes: "run_day,external_id",
    career_shortlists: "run_day",
    career_mail_events: "message_id",
    career_swelist: "listing_id",
    career_documents: "kind",
    user_credentials: "provider",
  };
  const columns: Record<string, string> = {
    users:
      "username,user_id,email,color,text,accent,mobile,desktop,boxes,theme_mode,surface_style,dismissed_guides",
    career_mail_links: "user_id,draft_followups,last_sync_at",
  };
  async function readTable(
    table: string,
    select = columns[table] ?? "*",
  ): Promise<unknown[]> {
    const restricted = [
      "expenses",
      "subscriptions",
      "discovery_reviews",
      "discovery_requests",
    ].includes(table);
    const url = new URL(
      "/rest/v1/" + (restricted ? "rpc/export_restricted_records" : table),
      base,
    );
    if (!restricted) {
      url.searchParams.set("select", select);
      url.searchParams.set("user_id", "eq." + user!.id);
      url.searchParams.set("order", keys[table] ?? "id");
      url.searchParams.set("limit", "100");
    }
    const result: unknown[] = [];
    while (true) {
      if (!restricted) url.searchParams.set("offset", String(result.length));
      const resp = await fetch(url, {
        method: restricted ? "POST" : "GET",
        headers: { ...headers, "Content-Type": "application/json" },
        body: restricted
          ? JSON.stringify({ source_name: table, page_start: result.length })
          : undefined,
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(12000),
      });
      if (!resp.ok) throw Error("Export unavailable");
      const page: unknown = await resp.json();
      if (!Array.isArray(page)) throw Error("Invalid export");
      result.push(...page);
      if (page.length < 100) return result;
    }
  }
  try {
    const entries = await Promise.all(
      USER_TABLES.map(async (table) => [table, await readTable(table)]),
    );
    // Export only provider names for secrets—never encrypted envelopes or tokens.
    const [credentials, plaidConnections] = await Promise.all([
      readTable("user_credentials", "provider,updated_at"),
      readTable("plaid_connections", "id,environment,created_at"),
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
    return res.status(200).send(JSON.stringify(payload));
  } catch {
    return res.status(503).json({ error: "Could not export account data." });
  }
}
