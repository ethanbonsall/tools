import { test } from "node:test";
import assert from "node:assert/strict";
import {
  maskSecret,
  openCredential,
  sealCredential,
  validateGeminiCreds,
  validatePlaidCreds,
} from "../lib/credentialsServer.ts";
import { resolvePlaidConfig } from "../lib/plaidServer.ts";
import { resolveResumeAi } from "../lib/resumeAi.ts";
import { shouldSyncQuery } from "../lib/sync.ts";

test("credential envelopes bind ciphertext to owner, provider, and key", () => {
  const keyA = Buffer.alloc(32, 7);
  const keyB = Buffer.alloc(32, 9);
  const payload = {
    mode: "sandbox",
    client_id: "client-123",
    secret: "secret-abc-9999",
  };
  const envelope = sealCredential("alice", "plaid", payload, keyA);
  assert.doesNotMatch(envelope, /secret-abc|client-123/);
  assert.deepEqual(openCredential("alice", "plaid", envelope, keyA), payload);
  assert.throws(() => openCredential("bob", "plaid", envelope, keyA));
  assert.throws(() => openCredential("alice", "gemini", envelope, keyA));
  assert.throws(() => openCredential("alice", "plaid", envelope, keyB));
});

test("secret masking and credential validation enforce safe inputs", () => {
  assert.equal(maskSecret("AIzaSyFakeKey1234"), "••••1234");
  assert.equal(maskSecret("ab"), "••••");
  assert.equal(maskSecret(""), "");

  assert.deepEqual(
    validatePlaidCreds({
      mode: "production",
      client_id: " id123 ",
      secret: " sec456 ",
      redirect: "https://tools.example.com/finances",
    }),
    {
      mode: "production",
      client_id: "id123",
      secret: "sec456",
      redirect: "https://tools.example.com/finances",
    },
  );
  assert.equal(
    validatePlaidCreds({
      mode: "sandbox",
      client_id: "id",
      secret: "sec",
    }),
    null,
  );
  assert.equal(
    validatePlaidCreds({
      mode: "production",
      client_id: "id",
      secret: "sec",
      redirect: "http://evil.com/finances",
    }),
    null,
  );
  assert.equal(
    validatePlaidCreds({
      mode: "production",
      client_id: "has space",
      secret: "sec",
    }),
    null,
  );

  assert.deepEqual(
    validateGeminiCreds({
      api_key: "AIzaSyValidFixtureKey12345",
      mode: "profile",
      model: "gemini-2.5-flash",
    }),
    {
      api_key: "AIzaSyValidFixtureKey12345",
      mode: "profile",
      model: "gemini-2.5-flash",
    },
  );
  assert.equal(
    validateGeminiCreds({ api_key: "short", mode: "posting" }),
    null,
  );
  assert.equal(
    validateGeminiCreds({
      api_key: "AIzaSyValidFixtureKey12345",
      mode: "posting",
      model: "../bad",
    }),
    null,
  );
});

test("resolvePlaidConfig and resolveResumeAi prefer user credentials over server defaults", () => {
  const key = Buffer.alloc(32, 3);
  const prevAllowed = process.env.PLAID_ALLOWED_USER_IDS;
  const prevGeminiAllowed = process.env.GEMINI_ALLOWED_USER_IDS;
  const prevGeminiKey = process.env.GEMINI_API_KEY;
  try {
    process.env.PLAID_ALLOWED_USER_IDS = "alice";
    process.env.GEMINI_ALLOWED_USER_IDS = "alice";
    process.env.GEMINI_API_KEY = "server-gemini-fixture";

    const userPlaid = resolvePlaidConfig(
      "bob",
      { mode: "production", client_id: "bob-id", secret: "bob-secret" },
      key,
    );
    assert.equal(userPlaid?.source, "user");
    assert.equal(userPlaid?.client_id, "bob-id");
    assert.equal(userPlaid?.mode, "production");

    assert.equal(
      resolvePlaidConfig(
        "bob",
        { mode: "sandbox", client_id: "bob-id", secret: "bob-secret" },
        key,
      ),
      null,
    );

    assert.equal(resolvePlaidConfig("bob", null, key), null);

    const userAi = resolveResumeAi("bob", {
      api_key: "bob-gemini-key-123456",
      mode: "profile",
      model: "gemini-custom",
    });
    assert.deepEqual(userAi, {
      apiKey: "bob-gemini-key-123456",
      mode: "profile",
      model: "gemini-custom",
      source: "user",
    });

    const srvAi = resolveResumeAi("alice", null);
    assert.equal(srvAi.source, "server");
    assert.equal(srvAi.apiKey, "server-gemini-fixture");

    assert.equal(resolveResumeAi("bob", null).mode, "off");
  } finally {
    process.env.PLAID_ALLOWED_USER_IDS = prevAllowed;
    process.env.GEMINI_ALLOWED_USER_IDS = prevGeminiAllowed;
    process.env.GEMINI_API_KEY = prevGeminiKey;
  }
});

test("cross-device sync only refreshes owner syncable non-mutating queries", () => {
  assert.equal(
    shouldSyncQuery(["ideas", "alice", "all", "full"], "alice", () => false),
    true,
  );
  assert.equal(
    shouldSyncQuery(["ideas", "bob", "all", "full"], "alice", () => false),
    false,
  );
  assert.equal(
    shouldSyncQuery(["banks", "alice"], "alice", () => false),
    false,
  );
  assert.equal(
    shouldSyncQuery(
      ["ideas", "alice", "all", "full"],
      "alice",
      (s) => s === "ideas",
    ),
    false,
  );
});
