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
      return Response.json({ id: "alice", email: "test@example.invalid" });
    if (path === "/auth/v1/token")
      return Response.json({
        user: { id: fault === "identity" ? "bob" : "alice" },
      });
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
  const request = () =>
    run(
      new Request("https://fixture.invalid", {
        method: "POST",
        headers: { Authorization: "Bearer test" },
        body: JSON.stringify({ password: "test", confirm: "DELETE" }),
      }),
    );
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
