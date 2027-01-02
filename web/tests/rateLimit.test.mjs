import test from "node:test";
import assert from "node:assert/strict";
import { makeGuard } from "../lib/rateLimit.mjs";

const req = {
  headers: { "x-forwarded-for": "spoofed" },
  socket: { remoteAddress: "192.0.2.11" },
};
function response() {
  return {
    code: 200,
    setHeader(k, v) {
      this[k] = v;
    },
    status(code) {
      this.code = code;
      return this;
    },
    json(body) {
      this.body = body;
    },
  };
}

test("shared counters isolate groups, accounts and server environments without raw IDs", async () => {
  const counters = new Map();
  const connect = () => async (key, max) => {
    const count = (counters.get(key) ?? 0) + 1;
    counters.set(key, count);
    return { success: count <= max, reset: Date.now() + 30000 };
  };
  const a = makeGuard(connect),
    b = makeGuard(connect);
  const res = response();
  assert.ok(await a(req, res, "export", "private-user"));
  assert.ok(await b(req, res, "export", "private-user"));
  assert.equal(await b(req, res, "export", "private-user"), false);
  assert.equal(res.code, 429);
  assert.ok(Number(res["Retry-After"]) > 0);
  assert.ok(await a(req, response(), "export", "other-user"));
  assert.ok(await a(req, response(), "ai", "private-user"));
  await a(req, response(), "auth");
  await b(
    { ...req, headers: { "x-forwarded-for": "different" } },
    response(),
    "auth",
  );
  assert.equal(counters.size, 4);
  assert.doesNotMatch(
    [...counters.keys()].join(),
    /private-user|other-user|192\.0|spoofed/,
  );
});

test("Redis failure blocks costly and sensitive operations while local service stays bounded", async () => {
  const guard = makeGuard(() => async () => {
    throw Error("unavailable");
  });
  for (const group of [
    "auth",
    "password",
    "deletion",
    "export",
    "ai",
    "plaid",
    "daily",
    "mail",
  ]) {
    const res = response();
    assert.equal(await guard(req, res, group), false);
    assert.equal(res.code, 503);
  }
  for (const group of ["session", "logout", "data"])
    assert.ok(await guard(req, response(), group));
  for (let i = 0; i < 120; i++) assert.ok(await guard(req, response(), "food"));
  const res = response();
  assert.equal(await guard(req, res, "food"), false);
  assert.equal(res.code, 429);
});

test("login bursts are limited before hitting Supabase", async (t) => {
  process.env.TURNSTILE_SECRET_KEY = "test";
  const { default: handler } = await import("../pages/api/session.ts");
  let calls = 0;
  t.mock.method(globalThis, "fetch", async (url) => {
    if (String(url).includes("siteverify")) return Response.json({success:true,hostname:"tools.ethanbonsall.com",action:"login"});
    calls++;
    return Response.json({}, { status: 400 });
  });
  for (let i = 0; i < 7; i++) {
    const res = response();
    await handler(
      {
        ...req,
        method: "POST",
        cookies: {},
        headers: {
          host: "tools.ethanbonsall.com",
          origin: "https://tools.ethanbonsall.com",
          "content-type": "application/json",
          "x-homebase": "1",
        },
        body: {
          action: "login",
          "cf-turnstile-response": "fixture",
          email: i % 2 ? "TEST@example.test" : "test@example.test",
          password: "fixture",
        },
      },
      res,
    );
    if (i === 6) assert.equal(res.code, 429);
  }
  assert.equal(calls, 6);
});

test("widget operations have independent per-user budgets", async () => {
  const { widgetGroup } = await import("../lib/rateLimit.mjs");
  const guard = makeGuard(() => null);
  assert.equal(widgetGroup("draft"), "widget");
  assert.equal(widgetGroup("save"), "widget");
  assert.equal(widgetGroup("__proto__"), "widget");
  for (const [group, count] of [
    ["answers", 40], [widgetGroup("cover-letter"), 15],
    ["resumeGenerate", 15], [widgetGroup("resume"), 60],
    [widgetGroup("applied"), 60], [widgetGroup(undefined), 120],
  ]) {
    for (let i = 0; i < count; i++)
      assert.ok(await guard(req, response(), group, "owner"));
    const res = response();
    assert.equal(await guard(req, res, group, "owner"), false);
    assert.equal(res.code, 429);
    assert.ok(await guard(req, response(), group, "another"));
  }
});
