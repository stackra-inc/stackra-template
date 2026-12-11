/**
 * Stackra file contract:
 * Purpose: proves the git hooks run this repository's own lefthook or stop with a clear message, and never a
 *          stranger's binary found on PATH. lefthook.yml's `lefthook:` key makes every hook script in
 *          .git/hooks start lefthook through .github/scripts/lefthook.sh; these tests run that script in a throwaway
 *          worktree with a decoy `lefthook` and a decoy `mint` first on PATH (the two names lefthook's own fallback
 *          chain would pick up), and check which binary ran: the workspace install when there is one, the
 *          mise-pinned version when there is not, and none at all (exit 1, one message naming the tool and the fix)
 *          when neither exists. It also holds the wiring in place: the `lefthook:` key, the mise pin and its match
 *          with the `release` catalog version.
 * Boundary: runs the script with `sh` against folders it creates under the system temporary folder and removes
 *           afterwards; the `mise` it puts on PATH is a stub that answers `which` and `install`, so no real tool is
 *           installed. Reads lefthook.yml, mise.toml and pnpm-workspace.yaml from this checkout; writes nothing in it.
 * Runtime: node (`node --test ".github/scripts/__tests__/*.test.mjs"`, the `scripts` check of preview-gate.mjs)
 * Governing contract: Stackra ADR 0027 (one pinned toolchain for editor, hooks and CI)
 */
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

/** The resolver under test, from the root of this checkout (node --test runs from there). */
const SCRIPT = ".github/scripts/lefthook.sh";

/**
 * Writes an executable shell script that records its own name and arguments in `log`, so a test can tell which
 * binary ran.
 *
 * @param path - where to write the script.
 * @param name - the label it writes to the log.
 * @param log - the log file every stub appends to.
 */
function stub(path, name, log) {
  writeFileSync(path, `#!/bin/sh\necho "${name} $*" >> "${log}"\n`);
  chmodSync(path, 0o755);
}

/**
 * Builds a throwaway worktree with the resolver at its usual path, a bin folder holding the decoys, and (when asked)
 * a workspace install, a mise pin and a stub `mise`.
 *
 * @param options - what the worktree has.
 * @param options.installed - whether `node_modules/.bin/lefthook` exists.
 * @param options.pinned - whether mise.toml pins `npm:lefthook`.
 * @param options.mise - the stub mise's behaviour: `undefined` (no mise on PATH), `"ready"` (the pin is installed),
 *   `"installs"` (missing until `mise install` runs) or `"fails"` (cannot install it).
 * @returns the worktree, the log path and a `run` function that starts the script as a hook would.
 */
function worktree({ installed = false, pinned = false, mise } = {}) {
  const root = mkdtempSync(join(tmpdir(), "lefthook-resolve-"));
  const top = join(root, "repo");
  const bin = join(root, "bin");
  const log = join(root, "ran.log");
  mkdirSync(join(top, ".github", "scripts"), { recursive: true });
  mkdirSync(bin);
  execFileSync("git", ["init", "-q"], { cwd: top });
  copyFileSync(SCRIPT, join(top, SCRIPT));
  // The decoys: the first names lefthook's own fallback chain would run.
  stub(join(bin, "lefthook"), "decoy-lefthook", log);
  stub(join(bin, "mint"), "decoy-mint", log);
  if (installed) {
    mkdirSync(join(top, "node_modules", ".bin"), { recursive: true });
    stub(join(top, "node_modules", ".bin", "lefthook"), "installed-lefthook", log);
  }
  if (pinned) writeFileSync(join(top, "mise.toml"), '[tools]\n"npm:lefthook" = "2.2.1"\n');
  if (mise) {
    // The binary mise would hand back for the pin, outside PATH.
    const pinnedBin = join(root, "mise-installs", "lefthook");
    mkdirSync(join(root, "mise-installs"));
    stub(pinnedBin, "pinned-lefthook", log);
    const marker = join(root, "mise-installed");
    if (mise === "ready") writeFileSync(marker, "");
    writeFileSync(
      join(bin, "mise"),
      [
        "#!/bin/sh",
        `case "$1" in`,
        `  which) [ -f "${marker}" ] && [ "$2" = lefthook ] && echo "${pinnedBin}" && exit 0; exit 1 ;;`,
        `  install) ${mise === "fails" ? "exit 1" : `touch "${marker}"; exit 0`} ;;`,
        "esac",
        "exit 2",
        "",
      ].join("\n"),
    );
    chmodSync(join(bin, "mise"), 0o755);
  }
  /** Runs the resolver from the worktree's top, as git runs a hook, with the decoys first on PATH. */
  const run = () =>
    spawnSync("sh", [SCRIPT, "run", "pre-commit"], {
      cwd: top,
      encoding: "utf8",
      env: { ...process.env, PATH: `${bin}:/usr/bin:/bin`, LEFTHOOK_BIN: "" },
    });
  const ran = () => (existsSync(log) ? readFileSync(log, "utf8").trim().split("\n") : []);
  return { root, run, ran };
}

test("the workspace install runs, and the decoys on PATH do not", (t) => {
  const tree = worktree({ installed: true, pinned: true, mise: "ready" });
  t.after(() => rmSync(tree.root, { recursive: true, force: true }));
  const result = tree.run();
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(tree.ran(), ["installed-lefthook run pre-commit"]);
});

test("with no node_modules, the mise-pinned lefthook runs, and the decoys do not", (t) => {
  const tree = worktree({ pinned: true, mise: "ready" });
  t.after(() => rmSync(tree.root, { recursive: true, force: true }));
  const result = tree.run();
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(tree.ran(), ["pinned-lefthook run pre-commit"]);
});

test("a pin mise has not installed yet is installed, then run", (t) => {
  const tree = worktree({ pinned: true, mise: "installs" });
  t.after(() => rmSync(tree.root, { recursive: true, force: true }));
  const result = tree.run();
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(tree.ran(), ["pinned-lefthook run pre-commit"]);
});

for (const [name, options] of [
  ["no install, no mise", {}],
  ["no install, mise without the pin", { mise: "ready" }],
  ["no install, a pin mise cannot install", { pinned: true, mise: "fails" }],
]) {
  test(`${name}: the hook stops with one clear message and no decoy runs`, (t) => {
    const tree = worktree(options);
    t.after(() => rmSync(tree.root, { recursive: true, force: true }));
    const result = tree.run();
    assert.equal(result.status, 1);
    assert.deepEqual(tree.ran(), [], "a decoy ran");
    assert.match(result.stderr, /lefthook was not found/);
    assert.match(result.stderr, /pnpm install/);
    assert.match(result.stderr, /mise install/);
  });
}

test("lefthook.yml starts every hook through the resolver", () => {
  const config = readFileSync("lefthook.yml", "utf8");
  assert.match(config, /^lefthook: sh \.github\/scripts\/lefthook\.sh$/m);
});

test("mise.toml pins lefthook at the release catalog's version", () => {
  const pin = readFileSync("mise.toml", "utf8").match(/^"npm:lefthook" = "([^"]+)"$/m);
  assert.ok(
    pin,
    'mise.toml must pin "npm:lefthook" so a worktree with no install can still run its hooks',
  );
  const catalog = readFileSync("pnpm-workspace.yaml", "utf8").match(/^ {4}lefthook: (\S+)$/m);
  assert.ok(catalog, "the release catalog must pin lefthook");
  assert.equal(
    pin[1],
    catalog[1],
    "the mise pin and the release catalog must name the same lefthook version",
  );
});
