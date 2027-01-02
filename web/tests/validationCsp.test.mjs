import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";

test("browser schemas never probe or compile JavaScript from strings", () => {
  const result = spawnSync(process.execPath, [
    "--experimental-strip-types", "--input-type=module", "-e", `
      let calls = 0;
      globalThis.Function = new Proxy(Function, {
        apply() { calls++; throw Error("CSP"); },
        construct() { calls++; throw Error("CSP"); }
      });
      const { planSchema, blankPlan } = await import("./lib/budget.ts");
      await import("./lib/resumeSchema.ts");
      await import("./lib/scanReview.ts");
      planSchema.parse(blankPlan);
      if (planSchema.safeParse({}).success || calls !== 0) process.exit(1);
    `,
  ], { cwd: new URL("../", import.meta.url), encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
});
