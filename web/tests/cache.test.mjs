import { test } from "node:test";
import assert from "node:assert/strict";
import { persistable, maxAge, removeLegacyCaches } from "../lib/appCache.ts";

test("only current account low-risk data persists for less than 30 days", () => {
  const allowed = (section, age = 0, owner = "a") => persistable({
    queryKey: [section, owner], state: { status: "success", dataUpdatedAt: Date.now() - age },
  }, "a");
  for (const section of ["todos", "appearance", "games", "goals", "ideas"]) {
    assert.equal(allowed(section), true);
    assert.equal(allowed(section, maxAge), false);
    assert.equal(allowed(section, 0, "b"), false);
  }
  for (const section of ["finance", "home", "health", "career", "profile", "session"]) {
    assert.equal(allowed(section), false);
  }
});

test("upgrade removes old personal records and preserves unrelated settings", () => {
  const keys = ["ethans-tools-finance:a", "ethans-tools-health:b", "ethans-tools-todos:a",
    "ethans-tools-user:b", "theme", "auth-token"];
  globalThis.localStorage = {
    get length() { return keys.length; },
    key: (i) => keys[i],
    removeItem: (key) => keys.splice(keys.indexOf(key), 1),
  };
  removeLegacyCaches();
  assert.deepEqual(keys, ["theme", "auth-token"]);
  delete globalThis.localStorage;
});
