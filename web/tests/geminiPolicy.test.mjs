import test from "node:test";
import assert from "node:assert/strict";
import {
  geminiRequest,
  priorityModel,
  liteModel,
  priorityOwner,
} from "../lib/geminiPolicy.mjs";
import { resolveResumeAi } from "../lib/resumeAi.ts";

const id = "00000000-0000-4000-8000-000000000001";
const other = "00000000-0000-4000-8000-000000000002";

test("priority routing requires exact owner opt-in and reuses the existing key only on 429", async (t) => {
  const values = {
    GEMINI_PRIORITY_USER_ID: id,
    GEMINI_ALLOWED_USER_IDS: [id, other].join(","),
    GEMINI_API_KEY: "fixture",
    GEMINI_MODEL: "ordinary",
  };
  for (const [name, value] of Object.entries(values)) {
    const old = process.env[name];
    t.after(() => {
      if (old === undefined) delete process.env[name];
      else process.env[name] = old;
    });
    process.env[name] = value;
  }
  assert.equal(priorityOwner(id.slice(1)), false);
  const saved = { api_key: "other", mode: "profile", model: "custom" };
  assert.equal(resolveResumeAi(id, saved).apiKey, "fixture");
  assert.equal(resolveResumeAi(other, saved).apiKey, "other");
  const calls = [];
  let status = 429;
  const send = async (url, opts) => {
    calls.push([
      url.split("/models/")[1].split(":")[0],
      opts.headers["x-goog-api-key"],
    ]);
    return new Response(null, { status });
  };
  const init = { headers: { "x-goog-api-key": "fixture" } };
  assert.equal((await geminiRequest(id, "ordinary", send)(init)).status, 429);
  assert.deepEqual(calls, [
    [priorityModel, "fixture"],
    [liteModel, "fixture"],
  ]);
  for (status of [200, 400, 403, 500, 503]) {
    calls.length = 0;
    await geminiRequest(id, "ordinary", send)(init);
    assert.deepEqual(calls, [[priorityModel, "fixture"]]);
  }
  status = 429;
  calls.length = 0;
  await geminiRequest(other, "ordinary", send)(init);
  assert.deepEqual(calls, [["ordinary", "fixture"]]);
  delete process.env.GEMINI_PRIORITY_USER_ID;
  assert.equal(priorityOwner(id), false);
  process.env.GEMINI_PRIORITY_USER_ID = id;
  process.env.GEMINI_ALLOWED_USER_IDS = other;
  assert.equal(priorityOwner(id), false);
});
