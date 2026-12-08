/**
 * Stackra file contract:
 * Purpose: keeps `node_modules` ignored whether it is a folder or a symlink. Every tracked `.gitignore` (the root
 *          one, a member's, a starter overlay's) must write the rule as `node_modules`, never `node_modules/`: a
 *          trailing slash matches directories only, so the symlink a git worktree often has in place of its own
 *          install slips past it, shows in `git status`, and is copied into remote build uploads, where pnpm stops
 *          with ERR_PNPM_PACKAGE_MANAGER_SYMLINK_FAILED (STA-3687). The second test proves it on a real repository:
 *          a symlinked `node_modules` at the root and in a member is left out of the untracked-file listing that
 *          remote build uploads read (`git ls-files --others --exclude-standard`), and the slash form is shown to
 *          let the same symlink through, so the test fails if git's matching ever changes under it.
 * Boundary: reads `git ls-files` and the `.gitignore` files it names; writes only a throwaway repository under the
 *           system temporary folder, removed afterwards. Ships with every starter profile, so an app made by
 *           `stackra create` keeps the check.
 * Runtime: node (`node --test ".github/scripts/__tests__/*.test.mjs"`, the `scripts` check of preview-gate.mjs)
 * Governing contract: Stackra ADR 0294 decision 10 (generated and installed output is never tracked); STA-3687
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

/**
 * A `.gitignore` line that ignores `node_modules` as a directory only: the bare name, rooted (`/node_modules/`) or
 * in every folder (`** /node_modules/`), followed by a slash and nothing else but trailing blanks.
 */
const DIRECTORY_ONLY = /^\s*\/?(?:\*\*\/)?node_modules\/\s*$/;

/** A `.gitignore` line that ignores `node_modules` as a folder or a file, which covers a symlink. */
const ANY_KIND = /^\s*\/?(?:\*\*\/)?node_modules\s*$/;

/** Every tracked `.gitignore`, at any depth, that exists in this checkout. */
const gitignores = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" })
  .split("\0")
  .filter((path) => (path === ".gitignore" || path.endsWith("/.gitignore")) && existsSync(path));

test("no tracked .gitignore ignores node_modules as a directory only", () => {
  const offenders = gitignores.flatMap((path) =>
    readFileSync(path, "utf8")
      .split("\n")
      .map((line, index) => ({ path, line, number: index + 1 }))
      .filter(({ line }) => DIRECTORY_ONLY.test(line)),
  );
  assert.deepEqual(
    offenders.map(({ path, number, line }) => `${path}:${number}: ${line.trim()}`),
    [],
    "write `node_modules` without the trailing slash, so a symlinked install is ignored too (STA-3687)",
  );
});

test("the root .gitignore ignores node_modules of any kind", () => {
  const lines = readFileSync(".gitignore", "utf8").split("\n");
  assert.ok(
    lines.some((line) => ANY_KIND.test(line)),
    "the root .gitignore must list `node_modules` (no trailing slash)",
  );
});

/**
 * The untracked files git would hand a remote build upload in a fresh repository whose `.gitignore` is `rules`,
 * with a symlinked `node_modules` at the root and in a member.
 *
 * @param rules - the `.gitignore` text to try.
 * @returns the paths `git ls-files --others --exclude-standard` lists, the same listing a remote build upload reads.
 */
function untrackedWith(rules) {
  const root = mkdtempSync(join(tmpdir(), "gitignore-symlink-"));
  try {
    execFileSync("git", ["init", "-q"], { cwd: root });
    writeFileSync(join(root, ".gitignore"), rules);
    // The install a worktree links to: a real folder elsewhere, as the main checkout's node_modules would be.
    const install = mkdtempSync(join(tmpdir(), "gitignore-install-"));
    mkdirSync(join(install, "pkg"), { recursive: true });
    writeFileSync(join(install, "pkg", "index.js"), "export {};\n");
    symlinkSync(install, join(root, "node_modules"));
    mkdirSync(join(root, "services", "example"), { recursive: true });
    writeFileSync(join(root, "services", "example", "package.json"), "{}\n");
    symlinkSync(install, join(root, "services", "example", "node_modules"));
    const listed = execFileSync("git", ["ls-files", "--others", "--exclude-standard"], {
      cwd: root,
      encoding: "utf8",
    });
    rmSync(install, { recursive: true, force: true });
    return listed.split("\n").filter(Boolean);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test("a symlinked node_modules stays out of git and of a remote build upload", () => {
  const listed = untrackedWith(readFileSync(".gitignore", "utf8"));
  assert.deepEqual(
    listed.filter((path) => path.split("/").includes("node_modules")),
    [],
    "the root .gitignore lets a symlinked node_modules through",
  );
  // The member's own file is still listed, so the listing itself worked.
  assert.ok(listed.includes("services/example/package.json"));
});

test("the trailing-slash form is the one that leaks (control)", () => {
  const listed = untrackedWith("node_modules/\n");
  assert.ok(
    listed.includes("node_modules"),
    "git no longer lists a symlink under a `node_modules/` rule: revisit STA-3687",
  );
});
