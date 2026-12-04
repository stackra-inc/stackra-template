/**
 * Stackra file contract:
 * Purpose: holds the house file header in place: every tracked file of a type that can carry a comment opens with
 *          the four-field header (Purpose, Boundary, Runtime, Governing contract) under "Stackra file contract:",
 *          unless the allow-list below names it with the reason it has none.
 * Boundary: reads `git ls-files` and the first lines of each file; it never judges the comments themselves, and
 *           it never writes. Files of a type that cannot carry a comment (strict JSON, images, plain text) are not
 *           checked at all; the allow-list covers files of a commentable type that must or may not carry one.
 * Runtime: node (`node --test ".github/scripts/__tests__/*.test.mjs"`, the `scripts` check of preview-gate.mjs)
 * Governing contract: Stackra ADR 0007 (documentation standard: every authored file has a header)
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { basename, join, matchesGlob } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

/** The repository root, two folders above this file. */
const ROOT = fileURLToPath(new URL("../../../", import.meta.url));

/**
 * The extensions whose files can carry a comment: `#` (YAML, TOML, shell), `//` and block comments (JavaScript,
 * TypeScript, JSONC, JSON5, CSS) and `<!-- -->` (Markdown, HTML). A `.overlay` suffix is dropped first, so an
 * overlay is judged by the file it becomes.
 */
const COMMENTABLE = /\.(?:ya?ml|toml|sh|m?js|cjs|mts|cts|tsx?|jsonc|json5|css|md|mdx|html)$/;

/** Dot files whose comment marker is `#`. */
const COMMENTABLE_NAMES = new Set([
  ".gitignore",
  ".gitattributes",
  ".editorconfig",
  ".npmrc",
  ".gitleaksignore",
]);

/** VS Code reads its `.json` files as JSON with comments, so they can carry the header too. */
const VSCODE_JSON = /(?:^|\/)\.vscode\/[^/]+\.json$/;

/** The four fields of the house header, in order. */
const FIELDS = ["Purpose:", "Boundary:", "Runtime:", "Governing contract:"];

/** How far down the header's opening line may sit: after a shebang, a schema line or a spell-check switch. */
const OPENING_WITHIN = 15;

/** How far down the last field may sit: a long Purpose or Boundary runs to many lines. */
const FIELDS_WITHIN = 120;

/**
 * Files of a commentable type that have no header, each glob with its reason. Node `path.matchesGlob` semantics on
 * the path from the repository root; `**` does not cross a folder whose name starts with a dot, so those are
 * spelled out. A new entry needs a reason as concrete as these.
 */
const ALLOWED = new Map([
  // Written by a tool, which would drop a header on its next run.
  ["pnpm-lock.yaml", "written by pnpm"],
  ["**/CHANGELOG.md", "written by Changesets on release"],
  // The text is the product: a comment would end up where the text goes.
  [".github/pull_request_template.md", "its whole text is copied into every pull request's body"],
  [
    "**/.github/pull_request_template.md",
    "its whole text is copied into every pull request's body",
  ],
  ["assets/store/**/*.md", "store listing text, uploaded as written"],
  // The agent setup: each file opens with frontmatter (its `description` explains it) and its body is the
  // agent's prompt; the reference folder is vendored exactly as published.
  [".agents/agents/**", "frontmatter opens the file; its `description` is the explanation"],
  [".agents/rules/**", "frontmatter opens the file; its `description` is the explanation"],
  [".agents/skills/**", "frontmatter opens the file; its `description` is the explanation"],
  [".agents/reference/**", "vendored as published; .agents/reference/README.md explains it"],
  // Member files kept as `stackra new` writes them (the formatter ignores them for the same reason).
  ["services/*/turbo.jsonc", "kept as `stackra new` writes it"],
  ["packages/*/*/turbo.jsonc", "kept as `stackra new` writes it"],
  ["apps/*/turbo.jsonc", "kept as `stackra new` writes it"],
  ["apps/*/index.html", "kept as `stackra new` writes it"],
  ["apps/*/src/styles/app.css", "kept as `stackra new` writes it"],
  // Not given a header yet: the front pages and agent entries are being rewritten in their own changes, and
  // the code owners file is edited only by its owners. Remove an entry when its file gains a header.
  ["README.md", "not given a header yet"],
  ["AGENTS.md", "not given a header yet"],
  ["starter/*/README.md", "not given a header yet"],
  ["starter/*/AGENTS.md", "not given a header yet"],
  ["services/example/README.md", "not given a header yet"],
  ["services/example/AGENTS.md", "not given a header yet"],
  ["packages/application/example/README.md", "not given a header yet"],
  ["packages/application/example/AGENTS.md", "not given a header yet"],
  ["apps/console/README.md", "not given a header yet"],
  ["apps/console/AGENTS.md", "not given a header yet"],
  [".changeset/README.md", "not given a header yet"],
  ["opencode.jsonc", "not given a header yet"],
  [".github/CODEOWNERS", "not given a header yet"],
  // Its header lacks the Runtime field.
  ["services/example/runway.yaml", "its header lacks the Runtime field"],
]);

/**
 * Whether a path is a file of a type that can carry a comment.
 * @param path - the path from the repository root.
 * @returns true when the header check applies to it.
 * @example
 * commentable("lefthook.yml"); // true
 * commentable("package.json"); // false
 */
function commentable(path) {
  const target = path.replace(/\.overlay$/, "");
  return (
    COMMENTABLE.test(target) ||
    COMMENTABLE_NAMES.has(basename(target)) ||
    VSCODE_JSON.test(target) ||
    basename(target) === "CODEOWNERS"
  );
}

/**
 * Why a file has no header check, or undefined when it has one.
 * @param path - the path from the repository root.
 * @returns the allow-list's reason, if a glob matches.
 */
function allowed(path) {
  for (const [glob, reason] of ALLOWED) if (matchesGlob(path, glob)) return reason;
  return undefined;
}

/**
 * What is wrong with a file's header, or undefined when it is complete.
 * @param text - the file's text.
 * @returns the problem, in a few words.
 * @example
 * headerProblem("# Stackra file contract:\n# Purpose: a\n# Boundary: b\n# Runtime: c\n# Governing contract: d\n");
 * // undefined
 */
function headerProblem(text) {
  const lines = text.split("\n");
  const opening = lines.findIndex((line) => line.includes("Stackra file contract:"));
  if (opening < 0 || opening >= OPENING_WITHIN) return "no `Stackra file contract:` header";
  const head = lines.slice(opening, FIELDS_WITHIN);
  // Each field is looked for after the one before it, so the order is checked too.
  let rest = head;
  for (const field of FIELDS) {
    const found = rest.findIndex((line) => line.includes(field));
    if (found < 0) return `no ${field} field in the header`;
    rest = rest.slice(found + 1);
  }
  return undefined;
}

/** The tracked files of this checkout. */
function tracked() {
  const result = spawnSync("git", ["ls-files", "-z"], { cwd: ROOT, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.split("\0").filter(Boolean);
}

test("headerProblem accepts the four fields in order and names the first one missing", () => {
  const full =
    "# Stackra file contract:\n# Purpose: a\n# Boundary: b\n# Runtime: c\n# Governing contract: d\n";
  assert.equal(headerProblem(full), undefined);
  assert.equal(headerProblem(`#!/usr/bin/env node\n${full}`), undefined);
  assert.equal(headerProblem("a: 1\n"), "no `Stackra file contract:` header");
  assert.equal(
    headerProblem(full.replace("# Runtime: c\n", "")),
    "no Runtime: field in the header",
  );
  assert.equal(
    headerProblem(`${"\n".repeat(OPENING_WITHIN)}${full}`),
    "no `Stackra file contract:` header",
  );
});

test("commentable judges an overlay by the file it becomes, and strict JSON is never checked", () => {
  assert.equal(commentable("lefthook.yml"), true);
  assert.equal(commentable(".gitignore"), true);
  assert.equal(commentable("x/.vscode/settings.json.overlay"), true);
  assert.equal(commentable(".vscode/tasks.json"), true);
  assert.equal(commentable("package.json"), false);
  assert.equal(commentable(".claude/settings.json.overlay"), false);
  assert.equal(commentable("assets/brand/logo.png"), false);
});

test("every tracked file of a commentable type opens with the house header, or the allow-list says why not", () => {
  const missing = [];
  for (const path of tracked()) {
    if (!commentable(path) || allowed(path) !== undefined) continue;
    const bytes = readFileSync(join(ROOT, path));
    if (bytes.includes(0)) continue;
    const problem = headerProblem(bytes.toString("utf8"));
    if (problem !== undefined) missing.push(`${path}: ${problem}`);
  }
  assert.deepEqual(
    missing,
    [],
    "add the four-field header, or an allow-list entry with its reason",
  );
});
