/**
 * Stackra file contract:
 * Purpose: the test of the registry probe's wiring in deploy.yml: the workflow guards the template repository under
 *          both organisations, then runs the same fail-closed probe as the Quality Gate.
 * Boundary: the workflow text only. It sits apart from registry-probe.test.mjs because a minimal app made by
 *           `stackra create` gets the probe and that test but no deploy workflow.
 * Runtime: node (`node --test ".github/scripts/__tests__/*.test.mjs"`, the `scripts` check of preview-gate.mjs)
 * Governing contract: Stackra ADR 0019 (a check that cannot run fails). STA-2884.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

test("deploy.yml guards the template under both organisations, then runs the same fail-closed probe", () => {
  const workflow = readFileSync(new URL("../../workflows/deploy.yml", import.meta.url), "utf8");
  assert.match(workflow, /figentra\/stackra-template \| stackra-inc\/stackra-template\)/);
  const start = workflow.indexOf("      - name: Registry probe\n");
  assert.ok(start > 0, "deploy.yml has a Registry probe step");
  const step = workflow.slice(start, workflow.indexOf("\n  # ", start));
  assert.match(step, /^ {8}if: steps\.guard\.outputs\.deploy == 'true'$/m);
  assert.match(step, /^ {10}STACKRA_PRE_RELEASE: "false"$/m);
  assert.match(step, /^ {8}run: node \.github\/scripts\/registry-probe\.mjs$/m);
  assert.doesNotMatch(step, /continue-on-error|\|\| *true|published=false/);
  assert.doesNotMatch(
    workflow,
    /npm view .*>\/dev\/null 2>&1/,
    "no probe that swallows npm's error",
  );
});
