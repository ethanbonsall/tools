import { test } from "node:test";
import assert from "node:assert/strict";

process.env.TURNSTILE_SECRET_KEY = "test";
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.invalid";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "public-test";
const { default: handler } = await import("../pages/api/session.ts");

const headers = {
  host: "tools.ethanbonsall.com", origin: "https://tools.ethanbonsall.com",
  "content-type": "application/json", "x-homebase": "1",
};
const user = { id: "alice", email: "alice@example.test" };
const session = { access_token: "access-test", refresh_token: "rotate-test", expires_in: 3600, user };
const cookies = {
  "__Host-hb-access": session.access_token, "__Host-hb-refresh": session.refresh_token,
  "__Host-hb-window": String(Math.floor(Date.now()/1000) + 86400),
};
async function run(body, jar = {}, h = headers) {
  const res = {
    code: 200, headers: {},
    status(code) { this.code = code; return this; },
    setHeader(key, value) { this.headers[key] = value; },
    json(value) { this.value = value; },
    end(value) { this.value = value; },
  };
  await handler({ method: "POST", headers: h, cookies: jar, body }, res);
  return res;
}

test("reject cross-site requests before contacting Auth", async () => {
  const res = await run({ action: "session" }, cookies, { ...headers, origin: "https://other.test" });
  assert.equal(res.code, 403);
});

test("login issues only secure cookies and returns no tokens", async t => {
  t.mock.method(globalThis, "fetch", async (url) => Response.json(String(url).includes("siteverify") ? {success:true, hostname:headers.host, action:"login"} : session));
  const res = await run({ action: "login", "cf-turnstile-response":"login", email: user.email, password: "fixture" });
  assert.deepEqual(res.value, { user });
  const values = res.headers["Set-Cookie"];
  assert.match(values[0], /Max-Age=900/);
  assert.match(values[1], /Max-Age=1814400/);
  for (const value of values) assert.match(value, /Path=\/; HttpOnly; Secure; SameSite=Lax/);
  assert.match(res.headers["Cache-Control"], /no-store/);
});

test("rotation keeps the original deadline and logout revokes the session", async t => {
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url) => {
    calls.push(url);
    return Response.json(url.includes("token?") ? session : user);
  });
  const refreshed = await run({ action: "session" }, { ...cookies, "__Host-hb-access": undefined });
  assert.match(calls[0], /refresh_token/);
  assert.equal(refreshed.headers["Set-Cookie"].length, 2);
  assert.deepEqual(refreshed.value.user.id, user.id);
  const logout = await run({ action: "logout" }, cookies);
  assert.equal(logout.code, 204);
  assert.match(calls.at(-1), /logout\?scope=local/);
  for (const value of logout.headers["Set-Cookie"]) assert.match(value, /Max-Age=0/);
  const expired = await run({ action: "session" }, { ...cookies, "__Host-hb-window": "1" });
  assert.equal(expired.code, 401);
  assert.match(calls.at(-1), /logout\?scope=local/);
});

test("data requests bind to current owner and use only the user's bearer token", async t => {
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    if (String(url).endsWith("/user")) return Response.json(user);
    calls.push({ url, options });
    return Response.json([]);
  });
  const data = { action: "data", table: "todos", query: "?select=id", method: "GET", owner: user.id };
  assert.equal((await run({ ...data, owner: "bob" }, cookies)).code, 403);
  assert.equal((await run({ ...data, table: "unknown" }, cookies)).code, 403);
  assert.equal((await run(data, cookies)).code, 200);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].options.headers.Authorization, "Bearer access-test");
  assert.equal(calls[0].url.pathname, "/rest/v1/todos");
});

test("the browser query builder sends only same-origin requests with no tokens", async t => {
  const { supabase, changeAccount } = await import("../lib/supabaseClient.ts");
  const requests = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    requests.push({ url, options, data: JSON.parse(options.body) });
    return Response.json([{ id: 1 }]);
  });
  changeAccount("alice");
  const { data, error } = await supabase.from("todos").select("id").eq("user_id", "alice");
  assert.equal(error, null);
  assert.deepEqual(data, [{ id: 1 }]);
  await supabase.rpc("move_todos", { changes: [{ id: 1, priority: 1, task_date: null }] });
  for (const request of requests) {
    assert.equal(request.url, "/api/session");
    assert.equal(request.options.headers.Authorization, undefined);
    assert.equal(request.data.owner, "alice");
    assert.equal(request.options.cache, "no-store");
  }
  assert.equal(requests[0].data.table, "todos");
  assert.equal(requests[1].data.table, "rpc/move_todos");
  assert.equal(requests[1].data.method, "POST");
  changeAccount(null);
});

test("username update, password change, recovery, and reset never expose tokens", async t => {
  const seenCalls = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    if (String(url).includes("siteverify")) return Response.json({success:true, hostname:headers.host,action:options.body.get("response")});
    seenCalls.push({ url: String(url), method: options.method, body: options.body ? JSON.parse(options.body) : null });
    if (String(url).endsWith("/user") && options.method === "GET") return Response.json(user);
    if (String(url).endsWith("/user") && options.method === "PUT") {
      return Response.json({ ...user, user_metadata: seenCalls.at(-1).body?.data ?? {} });
    }
    if (String(url).includes("token?grant_type=password")) {
      if (seenCalls.at(-1).body?.password === "wrong-pass") {
        return Response.json({ error: "invalid_grant" }, { status: 400 });
      }
      return Response.json(session);
    }
    if (String(url).includes("recover")) return Response.json({});
    if (String(url).endsWith("/verify")) return Response.json(session);
    return Response.json({});
  });

  const upd = await run({ action: "update_profile", username: "ethan" }, cookies);
  assert.equal(upd.code, 200);
  assert.deepEqual(upd.value, { user: { id: user.id, email: user.email, username: "ethan" } });

  const badPw = await run({ action: "change_password", "cf-turnstile-response": "proof", currentPassword: "wrong-pass", newPassword: "new-password-1" }, cookies);
  assert.equal(badPw.code, 400);

  const okPw = await run({ action: "change_password", "cf-turnstile-response": "proof", currentPassword: "old-password", newPassword: "new-password-1" }, cookies);
  assert.equal(okPw.code, 200);
  assert.deepEqual(okPw.value, { ok: true });

  const rec = await run({ action: "recover", "cf-turnstile-response":"recover", email: user.email });
  assert.equal(rec.code, 200);
  assert.deepEqual(rec.value, { sent: true });

  const reset = await run({ action: "reset_password", "cf-turnstile-response":"reset_password", tokenHash: "hash-123", password: "reset-password-2" });
  assert.equal(reset.code, 200);
  assert.equal(reset.value.user.id, user.id);
  assert.equal(reset.value.access_token, undefined);
  assert.ok(reset.headers["Set-Cookie"].some((c) => c.includes("__Host-hb-access=")));
});

test("budget requests pass from the browser through the session route for their owner", async t => {
  const { supabase, changeAccount } = await import("../lib/supabaseClient.ts");
  const methods = [];
  let saved = null;
  t.mock.method(globalThis, "fetch", async (url, options) => {
    if (url === "/api/session") {
      const res = await run(JSON.parse(options.body), cookies);
      return new Response(res.value, { status: res.code, headers: res.headers });
    }
    if (String(url).endsWith("/auth/v1/user")) return Response.json(user);
    assert.equal(url.pathname, "/rest/v1/finance_plans");
    assert.equal(options.headers.Authorization, "Bearer access-test");
    methods.push(options.method);
    if (options.method === "GET") {
      assert.equal(url.searchParams.get("user_id"), "eq.alice");
      return Response.json(saved ? [saved] : []);
    }
    if (options.method === "PATCH")
      assert.equal(url.searchParams.get("revision"), "eq." + saved.revision);
    const row = JSON.parse(options.body);
    assert.equal(row.user_id, user.id);
    saved = { plan: row.plan, revision: row.revision };
    return Response.json(saved);
  });
  changeAccount(user.id);
  t.after(() => changeAccount(null));
  const plans = () => supabase.from("finance_plans");
  const load = () => plans().select("plan,revision").eq("user_id", user.id).maybeSingle();
  const initial = await load();
  assert.equal(initial.status, 200);
  assert.equal(initial.data, null);
  const row = { user_id: user.id, revision: crypto.randomUUID(), plan: { version: 1, cap: 250 } };
  const created = await plans().insert(row).select("plan,revision").single();
  assert.equal(created.data?.revision, row.revision);
  const updated = await plans().update({ ...row, revision: crypto.randomUUID(), plan: { ...row.plan, cap: 300 } })
    .eq("user_id", user.id).eq("revision", row.revision).select("plan,revision").single();
  assert.equal(updated.data?.plan.cap, 300);
  assert.deepEqual((await load()).data, updated.data);
  changeAccount("bob");
  assert.equal((await load()).status, 403);
  assert.deepEqual(methods, ["GET", "POST", "PATCH", "GET"]);
});
