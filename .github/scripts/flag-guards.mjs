/**
 * Stackra file contract:
 * Purpose: the helpers for guard tests of configuration flags. `declared` builds the pattern a guard test matches a
 *          flag with: the flag is there and holds `true` or `false`, whatever it holds today. `hardCodedFlags` finds
 *          the guard tests that pin a flag's current value instead (`/STACKRA_PRE_RELEASE: "false"/`), so switching
 *          the flag never fails a test while nothing is wrong (an app's switch pull request once failed that way).
 * Boundary: pure functions on text; reads and writes no file. The scan is line based: a line that asserts a match
 *           (`assert.match`, `.toMatch`, `.toContain`, `.includes`) and whose pattern sets a name to a literal `true`
 *           or `false` is a finding. `assert.doesNotMatch` and `.not.` assertions forbid a text and pass, a comparison
 *           (`== 'true'`) is not a setting, and `(true|false)` is the shape this module asks for. A line that tests
 *           behaviour for one value on purpose carries `flag-value-test:` and a reason, on that line or the one above.
 * Runtime: node (built-ins only, so the `scripts` check of preview-gate.mjs runs it before any install)
 * Governing contract: docs/testing.md ("Test a flag's shape, not its value"); Stackra ADR 0019 (a check that cannot
 *                     run fails).
 */

/** The opt-out marker: a line (or the line above it) that tests one value's behaviour on purpose names it with a reason. */
const OPT_OUT = "flag-value-test:";

/** A line that asserts a text matches or contains a pattern. Negative assertions are not in this list. */
const MATCH_ASSERTION = /\bassert\.match\(|\.toMatch\(|\.toContain\(|\.includes\(/;

/** A negative assertion: it forbids the text, so it never pins a flag's value. */
const NEGATIVE_ASSERTION = /\bassert\.doesNotMatch\(|\.not\.to/;

/**
 * A name set to a literal boolean inside a pattern: `NAME: "false"`, `enabled: true`, `FLAG=false`, with or without
 * quotes and regex escapes around the value. `==`, `!=`, `<=` and `>=` are comparisons, not settings.
 */
const PINNED_VALUE =
  /([A-Za-z_][\w.-]*)["'`\\]*\s*(?<![=!<>])[:=](?!=)\s*\\?["'`]?\\?(true|false)\b/g;

/**
 * A call of this module's own `declared(...)` helper. Its options are an object literal (`{ quoted: false }`), which
 * reads like a pinned flag, so the call is taken out of the line before the scan: the helper is the shape this module
 * asks for and never pins a value.
 */
const HELPER_CALL = /\bdeclared\([^)]*\)/g;

/**
 * The pattern a guard test matches a flag with: the flag is declared on its own line and holds a boolean.
 * @param name - the flag's key, such as `STACKRA_PRE_RELEASE`.
 * @param options - `indent`: the exact number of leading spaces (default: any); `quoted`: the value is written in
 *                  double quotes, as a workflow `env:` value is (default: true).
 * @returns a multi-line RegExp that matches `NAME: "true"` and `NAME: "false"` alike, and nothing else.
 * @example
 * assert.match(step, FLAG_GUARDS.declared("STACKRA_PRE_RELEASE", { indent: 10 }));
 */
function declared(name, options = {}) {
  const { indent, quoted = true } = options;
  const lead = indent === undefined ? " *" : ` {${indent}}`;
  const key = name.replaceAll(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const value = quoted ? '"(?:true|false)"' : "(?:true|false)";
  return new RegExp(`^${lead}${key}: ${value}$`, "m");
}

/**
 * The guard-test lines that pin a flag's current value.
 * @param text - the text of one test file.
 * @returns one finding per pinned flag: the 1-based line, the flag's name and the value it pins.
 * @example
 * hardCodedFlags('assert.match(step, /^ {10}STACKRA_PRE_RELEASE: "false"$/m);');
 * // [{ line: 1, name: "STACKRA_PRE_RELEASE", value: "false" }]
 */
function hardCodedFlags(text) {
  const lines = text.split("\n");
  const findings = [];
  lines.forEach((line, index) => {
    if (!MATCH_ASSERTION.test(line) || NEGATIVE_ASSERTION.test(line)) return;
    if (line.includes(OPT_OUT) || (lines[index - 1] ?? "").includes(OPT_OUT)) return;
    // The helper's options (`{ quoted: false }`) are not a flag: drop its calls, then scan what is left.
    for (const match of line.replace(HELPER_CALL, "").matchAll(PINNED_VALUE)) {
      findings.push({ line: index + 1, name: match[1], value: match[2] });
    }
  });
  return findings;
}

/** The guard-test helpers, one object as the other scripts here export theirs. */
export const FLAG_GUARDS = { OPT_OUT, declared, hardCodedFlags };
