import { test } from "node:test";
import assert from "node:assert/strict";
import { verifyChallenge } from "../lib/turnstile.mjs";
const hostname = "tools.ethanbonsall.com",
  origin = "https://" + hostname;
process.env.TURNSTILE_SECRET_KEY = "fixture";
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.invalid";
const { default: handler } = await import("../pages/api/session.ts");

async function request(action, token) {
  const res = {
    code: 200,
    setHeader() {},
    status(value) {
      this.code = value;
      return this;
    },
    json() {},
    end() {},
  };
  await handler(
    {
      method: "POST",
      headers: {
        origin,
        host: hostname,
        "x-homebase": "1",
        "content-type": "application/json",
      },
      cookies: {},
      body: {
        action,
        "cf-turnstile-response": token,
        email: "test@example.invalid",
        password: "long-password",
        code: "123456",
      },
    },
    res,
  );
  return res.code;
}

test("five actions reject missing proofs before calling Supabase", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () => {
    throw Error("unexpected request");
  });
  for (const action of [
    "login",
    "signup",
    "verify",
    "recover",
    "reset_password",
  ])
    assert.equal(await request(action), 403);
  assert.equal(fetch.mock.callCount(), 0);
});
test("native CAPTCHA routes forward one proof and respect Supabase rejection", async (t) => {
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.ok(url.startsWith("https://example.invalid/auth/v1/"));
    const proof = JSON.parse(options.body).gotrue_meta_security.captcha_token;
    calls.push(proof);
    return proof === "replay" ? Response.json({error_code:"captcha_failed"},{status:400}) : Response.json({});
  });
  for (const action of ["login","signup","recover"])
    assert.equal(await request(action,action),200);
  assert.equal(await request("login","replay"),403);
  assert.deepEqual(calls,["login","signup","recover","replay"]);
});
test("fail closed on invalid tokens, wrong origin, missing configuration, mismatched results or errors", async (t) => {
  const good = { success: true, hostname, action: "verify" };
  let reply = good;
  const f = t.mock.method(globalThis, "fetch", async () => {
    if (!reply) throw Error("offline");
    return Response.json(reply);
  });
  for (const invalid of [false, " ", "a".repeat(2049)])
    assert.equal(await verifyChallenge("verify", invalid, origin), false);
  assert.equal(
    await verifyChallenge("verify", "token", "https://other.example"),
    false,
  );
  delete process.env.TURNSTILE_SECRET_KEY;
  assert.equal(await verifyChallenge("verify", "token", origin), false);
  process.env.TURNSTILE_SECRET_KEY = "fixture";
  assert.equal(f.mock.callCount(), 0);
  for (reply of [
    { ...good, hostname: "localhost" },
    { ...good, hostname: "example.com" },
    { ...good, action: "login" },
    { ...good, success: "true" },
    null,
  ])
    assert.equal(await verifyChallenge("verify", "proof", origin), false);
  for (const action of ["session", "logout", "data", "change_password"])
    assert.equal(await verifyChallenge(action, null, origin), true);
});
