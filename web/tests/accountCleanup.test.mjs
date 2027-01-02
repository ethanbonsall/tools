import { test } from "node:test";
import assert from "node:assert/strict";

test("disposable account cleanup stops on failures and retries before Auth deletion", async (t) => {
  let run,
    fault,
    files = ["alice/transcript.pdf", "alice/other/doc.pdf"],
    attempts = 0;
  globalThis.Deno = {
    env: {
      get: (k) =>
        k === "SUPABASE_URL" ? "https://fixture.invalid" : "fixture",
    },
    serve: (fn) => (run = fn),
  };
  t.after(() => delete globalThis.Deno);
  await import("../supabase/functions/delete-account/index.ts");
  t.mock.method(globalThis, "fetch", async (url, options) => {
    const path = new URL(url).pathname;
    if (path === "/auth/v1/user")
      return Response.json({ id: fault === "identity" && options.headers.Authorization !== "Bearer " + original ? "bob" : "alice", email: "test@example.invalid" });
    if (path === "/rest/v1/rpc/account_cleanup_files") {
      assert.deepEqual(JSON.parse(options.body), { owner_id: "alice" });
      return Response.json(files, { status: fault === "bank" ? 409 : 200 });
    }
    if (path === "/storage/v1/object/career-documents") {
      assert.deepEqual(JSON.parse(options.body).prefixes, files);
      if (fault === "storage") return new Response(null, { status: 503 });
      files = fault === "partial" ? files.slice(1) : [];
      return Response.json([]);
    }
    assert.equal(path, "/auth/v1/admin/users/alice");
    attempts++;
    assert.equal(files.length, 0);
    return Response.json({}, { status: fault === "auth" ? 500 : 200 });
  });
  const token = (session_id, method, age = 0) =>
    "fixture." + Buffer.from(JSON.stringify({ sub: "alice", session_id,
      amr: [{method, timestamp: Math.floor(Date.now()/1000)-age}] })).toString("base64url") + ".mock";
  const original = token("first", "password", 300);
  const request = (verification = token("second","password")) =>
    run(
      new Request("https://fixture.invalid", {
        method: "POST",
        headers: { Authorization: "Bearer " + original },
        body: JSON.stringify({ verification, confirm: "DELETE" }),
      }),
    );
  for (const invalid of [original, token("first","password"), token("second","otp"), token("second","password",300)]) {
    assert.equal((await request(invalid)).status, 403);
    assert.equal(attempts, 0);
  }
  for (fault of ["identity", "bank", "storage", "partial", "auth"]) {
    const response = await request();
    assert.equal(response.ok, false);
    assert.equal((await response.json()).deleted, undefined);
    assert.equal(attempts, fault === "auth" ? 1 : 0);
  }
  fault = null;
  assert.deepEqual(await (await request()).json(), {
    deleted: true,
    plaidCleaned: true,
    storageCleaned: true,
  });
  assert.equal(attempts, 2);
});
