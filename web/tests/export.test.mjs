import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";

test("owner export paginates, excludes secrets and fails closed", async (t) => {
  const source = await readFile(
    new URL("../pages/api/account/export.ts", import.meta.url),
    "utf8",
  );
  const js = ts.transpile(
    source.replace(
      'import { requireApiSession } from "@/lib/serverAuth";',
      'const requireApiSession=async()=>({id:"alice"});',
    ),
    { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  );
  const { default: handler } = await import(
    "data:text/javascript;base64," + Buffer.from(js).toString("base64")
  );
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://fixture.invalid";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "fixture";
  let fail = false,
    code,
    body;
  const seen = new Set();
  t.mock.method(globalThis, "fetch", async (url, opts) => {
    const q = url.searchParams;
    const table = opts.body
      ? JSON.parse(opts.body).source_name
      : url.pathname.split("/").pop();
    seen.add(table);
    if (!opts.body) assert.equal(q.get("user_id"), "eq.alice");
    if (
      [
        "career_mail_links",
        "plaid_connections",
        "user_credentials",
        "users",
      ].includes(table)
    )
      assert.doesNotMatch(q.get("select"), /\*|envelope|token|hash/);
    if (table === "todos") {
      if (fail) return new Response(null, { status: 403 });
      return Response.json(
        Array(q.get("offset") === "0" ? 100 : 1).fill({ title: "fixture" }),
      );
    }
    return Response.json([]);
  });
  const res = {
    setHeader() {},
    status(n) {
      code = n;
      return this;
    },
    json(data) {
      body = data;
    },
    send(data) {
      body = JSON.parse(data);
    },
  };
  const req = { cookies: { "__Host-hb-access": "fixture" } };
  await handler(req, res);
  assert.equal(code, 200);
  assert.equal(body.data.todos.length, 101);
  assert.deepEqual([...seen].sort(), [
    "accounts",
    "career_applications",
    "career_daily_resumes",
    "career_discovery",
    "career_documents",
    "career_mail_events",
    "career_mail_links",
    "career_profiles",
    "career_shortlists",
    "career_swelist",
    "discovery_requests",
    "discovery_reviews",
    "expenses",
    "finance_plans",
    "finance_profiles",
    "goal_progress",
    "goals",
    "health_daily_logs",
    "health_events",
    "health_exercises",
    "health_meal_items",
    "health_meals",
    "health_profiles",
    "health_weight_goals",
    "plaid_connections",
    "recurring_rules",
    "subscriptions",
    "suggestions",
    "todos",
    "transactions",
    "user_credentials",
    "users",
    "workspace_entries",
  ]);
  fail = true;
  await handler(req, res);
  assert.equal(code, 503);
  assert.equal(body.data, undefined);
});
