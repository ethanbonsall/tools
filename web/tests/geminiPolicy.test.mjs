import test from "node:test";
import assert from "node:assert/strict";
import {
  defaultModel,
  geminiRequest,
  liteModel,
} from "../lib/geminiPolicy.mjs";
import { resolveResumeAi } from "../lib/resumeAi.ts";

const id = "00000000-0000-4000-8000-000000000001";
const other = "00000000-0000-4000-8000-000000000002";

test("geminiRequest routes directly to the requested model with defaultModel falling back to flash-lite", async (t) => {
  const values = {
    GEMINI_ALLOWED_USER_IDS: [id, other].join(","),
    GEMINI_API_KEY: "fixture",
  };
  for (const [name, value] of Object.entries(values)) {
    const old = process.env[name];
    t.after(() => {
      if (old === undefined) delete process.env[name];
      else process.env[name] = old;
    });
    process.env[name] = value;
  }
  const oldModel = process.env.GEMINI_MODEL;
  t.after(() => {
    if (oldModel === undefined) delete process.env.GEMINI_MODEL;
    else process.env.GEMINI_MODEL = oldModel;
  });
  delete process.env.GEMINI_MODEL;

  assert.equal(liteModel, "gemini-3.5-flash-lite");
  assert.equal(defaultModel(), liteModel);
  const saved = { api_key: "other", mode: "profile", model: "custom" };
  assert.equal(resolveResumeAi(id, saved).apiKey, "other");
  assert.equal(resolveResumeAi(other, null).model, liteModel);

  const calls = [];
  const send = async (url, opts) => {
    calls.push([
      url.split("/models/")[1].split(":")[0],
      opts.headers["x-goog-api-key"],
    ]);
    return new Response(null, { status: 429 });
  };
  const init = { headers: { "x-goog-api-key": "fixture" } };
  assert.equal((await geminiRequest(id, liteModel, send)(init)).status, 429);
  assert.deepEqual(calls, [[liteModel, "fixture"]]);
});
