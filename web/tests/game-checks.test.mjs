import { test } from "node:test";
import assert from "node:assert/strict";
import { flushGameCheck } from "../lib/gameChecks.ts";

const start = () => ({
  desired: true,
  confirmed: false,
  changedAt: Date.now(),
});
const current = () => true;

test("a rapid double toggle makes no write", async () => {
  const state = start();
  const writes = [];
  const saving = flushGameCheck(
    state,
    async (value) => writes.push(value),
    current,
    30,
  );
  state.desired = false;
  await saving;
  assert.deepEqual(writes, []);
});

test("clicks in flight coalesce to the last intent independently per game", async () => {
  const state = start(),
    other = start(),
    writes = [];
  const saving = flushGameCheck(
    state,
    async (played) => {
      writes.push(played);
      if (played) {
        await flushGameCheck(other, async () => {}, current, 0);
        state.desired = false;
        state.desired = true;
        state.desired = false;
      }
    },
    current,
    0,
  );
  await saving;
  assert.deepEqual(writes, [true, false]);
  assert.equal(state.confirmed, false);
  assert.equal(other.confirmed, true);
});

test("failed follow-up leaves the last confirmed value available for rollback", async () => {
  const state = start();
  await assert.rejects(
    flushGameCheck(
      state,
      async (played) => {
        if (!played) throw Error("rejected");
        state.desired = false;
      },
      current,
      0,
    ),
    /rejected/,
  );
  assert.equal(state.confirmed, true);
});

test("no delayed write after the session is cleared", async () => {
  const state = start();
  let active = true;
  const saving = flushGameCheck(
    state,
    async () => assert.fail("unexpected write"),
    () => active,
    30,
  );
  active = false;
  await saving;
  assert.equal(state.confirmed, false);
});
