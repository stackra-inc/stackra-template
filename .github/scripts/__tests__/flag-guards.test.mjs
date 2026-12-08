/**
 * Stackra file contract:
 * Purpose: tests of .github/scripts/flag-guards.mjs, and the check itself: `declared` matches a flag holding either
 *          boolean and nothing else; `hardCodedFlags` finds a guard test that pins a flag's current value and passes
 *          negative assertions, comparisons, the `(true|false)` shape, the `declared` helper's own options
 *          (`{ quoted: false }`) and opted-out behaviour tests; and no test of these scripts pins a flag's value.
 * Boundary: the pure functions on literal inputs, plus a read of the test files beside this one; no test runs, no
 *           install.
 * Runtime: node (`node --test ".github/scripts/__tests__/*.test.mjs"`, the `scripts` check of preview-gate.mjs)
 * Governing contract: docs/testing.md ("Test a flag's shape, not its value").
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";

import { FLAG_GUARDS } from "../flag-guards.mjs";

const { OPT_OUT, declared, hardCodedFlags } = FLAG_GUARDS;

/** A workflow step that declares the flag, with the value left to the test. */
const step = (value) =>
  `      - name: Registry probe\n        env:\n          STACKRA_PRE_RELEASE: ${value}\n`;

test("declared matches the flag holding either boolean, at the given indent, and nothing else", () => {
  const pattern = declared("STACKRA_PRE_RELEASE", { indent: 10 });
  assert.match(step('"false"'), pattern);
  assert.match(step('"true"'), pattern);
  assert.doesNotMatch(step('"yes"'), pattern);
  assert.doesNotMatch(step("false"), pattern, "an unquoted value is not the quoted shape");
  assert.doesNotMatch(
    step('"false"').replace("          ", "        "),
    pattern,
    "another indent is another key",
  );
  assert.doesNotMatch('          OTHER_FLAG: "false"\n', pattern);
  assert.match("enabled: true\n", declared("enabled", { quoted: false }));
  assert.match(
    "  feature.x: false\n",
    declared("feature.x", { quoted: false }),
    "a dot in the name is literal",
  );
  assert.doesNotMatch("  featureAx: false\n", declared("feature.x", { quoted: false }));
});

test("hardCodedFlags finds a guard test that pins a flag's current value", () => {
  const pinned = [
    'assert.match(step, /^ {10}STACKRA_PRE_RELEASE: "false"$/m);',
    "expect(config).toMatch(/telegram\\.enabled: false/);",
    'expect(text).toContain("TELEGRAM_ENABLED=true");',
    'assert.ok(yaml.includes("enabled: false"));',
  ].join("\n");
  assert.deepEqual(hardCodedFlags(pinned), [
    { line: 1, name: "STACKRA_PRE_RELEASE", value: "false" },
    { line: 2, name: "enabled", value: "false" },
    { line: 3, name: "TELEGRAM_ENABLED", value: "true" },
    { line: 4, name: "enabled", value: "false" },
  ]);
});

test("hardCodedFlags passes the shape, negative assertions, comparisons, other code and opted-out lines", () => {
  const clean = [
    'assert.match(step, /^ {10}STACKRA_PRE_RELEASE: "(true|false)"$/m);',
    'assert.match(step, declared("STACKRA_PRE_RELEASE"));',
    // The helper's own options are not a pinned flag (an unquoted flag in runway.yaml or a settings file).
    'assert.match(runway, FLAG_GUARDS.declared("telegram.enabled", { quoted: false }));',
    'assert.match(runway, declared("enabled", { indent: 2, quoted: false }), "the switch is declared");',
    "assert.doesNotMatch(step, /continue-on-error|published=false/);",
    "expect(text).not.toContain('enabled: true');",
    "assert.match(step, /if: steps\\.guard\\.outputs\\.deploy == 'true'$/m);",
    'const flags = ["LEFTHOOK=false git commit -m x"];',
    `// ${OPT_OUT} the refusal names the one value that opens the gate`,
    'assert.match(message, /STACKRA_PRE_RELEASE: "true"/);',
    `assert.match(message, /DEBUG: "true"/); // ${OPT_OUT} the debug banner text`,
  ].join("\n");
  assert.deepEqual(hardCodedFlags(clean), []);
});

test("no test of these scripts pins a flag's current value", () => {
  const folder = new URL("./", import.meta.url);
  const found = readdirSync(folder)
    .filter((name) => name.endsWith(".test.mjs") && name !== "flag-guards.test.mjs")
    .flatMap((name) =>
      hardCodedFlags(readFileSync(new URL(name, folder), "utf8")).map(
        (finding) => `${name}:${finding.line} pins ${finding.name} to ${finding.value}`,
      ),
    );
  assert.deepEqual(
    found,
    [],
    `match the flag's shape with FLAG_GUARDS.declared(name), or mark a behaviour test with "${OPT_OUT} <reason>"`,
  );
});
