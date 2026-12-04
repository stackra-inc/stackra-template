/**
 * Stackra file contract:
 * Purpose: keeps the front pages' badges true. Every version a static badge states on the template's README.md and on
 *          the README.md each starter profile writes (minimal, internal, full) must equal its source in the same
 *          tree: the Stackra CLI badge and every `@stackra/cli@<version>` command the catalog pin in
 *          pnpm-workspace.yaml, the Node and pnpm badges the major of mise.toml's pins (pnpm also the
 *          `packageManager` of package.json), the TypeScript badge the major of the catalog's `typescript`, and the
 *          licence badge the `license` of package.json (no licence badge where it is `UNLICENSED`). A badge that
 *          states a number with no source here fails, so a new one gets a check. Every relative `src`, `srcset` and
 *          `href` of the template's README must name a tracked file.
 * Boundary: reads this checkout (git ls-files, stackra.starter.yaml, the READMEs and their version sources through
 *           each profile's file map); writes nothing. Template tooling: no profile ships it (TEMPLATE_TOOLING in
 *           .github/scripts/starter-overlays.mjs). The catalog bump changes the CLI pin without the READMEs, so its
 *           pull request fails here until the badge and the command are moved too.
 * Runtime: node (`node --test ".github/scripts/__tests__/*.test.mjs"`, the `scripts` check of preview-gate.mjs)
 * Governing contract: Stackra ADR 0515 (the starter and its profiles); ADR 0013 (versions only from catalogs)
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";

import { STARTER_OVERLAYS } from "../starter-overlays.mjs";

const { htmlTargets, profileFiles, readYamlSubset } = STARTER_OVERLAYS;

/** The checkout's tracked files. */
const tracked = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" })
  .split("\0")
  .filter((path) => path !== "" && existsSync(path));
const manifest = readYamlSubset(readFileSync("stackra.starter.yaml", "utf8"));
const read = (path) => readFileSync(path, "utf8");

/**
 * Each front page with the tree its versions come from, as a map of target path to source file: the template's
 * own files for the root README, and each profile's file map (overlays included) for the README it writes.
 */
const PAGES = [
  ["template", new Map(tracked.map((path) => [path, path]))],
  ...["minimal", "internal", "full"].map((profile) => [
    profile,
    profileFiles(manifest, profile, tracked),
  ]),
];

/**
 * One shields.io path segment as the text it renders: `--` is a dash, `__` an underscore, `_` a space, then URL
 * escapes (shields.io's static badge syntax).
 */
const shieldsText = (segment) =>
  decodeURIComponent(
    segment.replaceAll("--", "\u0001").replaceAll("__", "\u0002").replaceAll("_", " "),
  )
    .replaceAll("\u0001", "-")
    .replaceAll("\u0002", "_");

/**
 * The static shields.io badges of a page: each `<img>` whose `src` is `img.shields.io/badge/<label>-<message>-<colour>`.
 * @param markdown - the page.
 * @returns each badge's alt text, label and message, as rendered.
 */
function badges(markdown) {
  const found = [];
  for (const [tag] of markdown.matchAll(/<img\b[^>]*>/g)) {
    const src = /\bsrc="https:\/\/img\.shields\.io\/badge\/([^"?]+)/.exec(tag)?.[1];
    if (src === undefined) continue;
    // A dash that is not doubled separates label, message and colour.
    const parts = src.split(/(?<!-)-(?!-)/);
    assert.equal(parts.length, 3, `a static badge is label-message-colour: ${src}`);
    const alt = /\balt="([^"]*)"/.exec(tag)?.[1] ?? "";
    found.push({ alt, label: shieldsText(parts[0]), message: shieldsText(parts[1]) });
  }
  return found;
}

/** The major of a version such as `24.22.0`. */
const major = (version) => /^(\d+)\./.exec(version)?.[1];

/**
 * The versions a tree pins, by the badge label that states them.
 * @param files - target path to source path.
 * @returns the expected message of each versioned badge label.
 */
function pinned(files) {
  const workspace = read(files.get("pnpm-workspace.yaml"));
  const mise = read(files.get("mise.toml"));
  const pkg = JSON.parse(read(files.get("package.json")));
  const cli = /^ {4}"@stackra\/cli": *(\S+)$/m.exec(workspace)?.[1];
  const typescript = /^ {4}typescript: *(\S+)$/m.exec(workspace)?.[1];
  const node = /^node = "([^"]+)"$/m.exec(mise)?.[1];
  const pnpm = /^pnpm = "([^"]+)"$/m.exec(mise)?.[1];
  for (const [name, value] of Object.entries({ cli, typescript, node, pnpm }))
    assert.ok(value !== undefined, `the ${name} pin is where this test reads it`);
  // Corepack reads packageManager and mise pins pnpm; a badge can only be true when the two agree.
  assert.equal(pkg.packageManager, `pnpm@${pnpm}`, "packageManager equals mise.toml's pnpm");
  return {
    "Stackra CLI": cli,
    Node: major(node),
    pnpm: major(pnpm),
    TypeScript: major(typescript),
    licence: pkg.license === "UNLICENSED" ? undefined : pkg.license,
  };
}

test("every version a front page's badge or create command states equals its source", () => {
  for (const [name, files] of PAGES) {
    const page = read(files.get("README.md"));
    const expected = pinned(files);
    const stated = badges(page);
    for (const { alt, label, message } of stated) {
      if (label in expected) {
        assert.equal(message, expected[label], `${name} README: the ${label} badge`);
        // The alt text is what a screen reader and a blocked image show: it says the same number.
        assert.ok(
          alt.includes(message),
          `${name} README: the ${label} badge's alt names ${message}`,
        );
      } else
        assert.doesNotMatch(
          message,
          /\d/,
          `${name} README: the ${label} badge states ${message}; give it a source in this test`,
        );
    }
    for (const [, version] of page.matchAll(/@stackra\/cli@([\w.-]+)/g))
      assert.equal(version, expected["Stackra CLI"], `${name} README: @stackra/cli@${version}`);
    // On a page with a badge row: a licence badge where the tree is licensed, and none where it is not.
    const licence = stated.filter(({ label }) => label === "licence");
    if (stated.length > 0)
      assert.equal(licence.length, expected.licence === undefined ? 0 : 1, `${name} licence badge`);
  }
});

test("the template's front page has each versioned badge and the CI badge", () => {
  const labels = new Set(badges(read("README.md")).map(({ label }) => label));
  for (const label of ["Stackra CLI", "Node", "pnpm", "TypeScript", "licence"])
    assert.ok(labels.has(label), `the README has the ${label} badge`);
  // GitHub's own Actions badge: it reads the workflow, so it works whatever the repository's visibility.
  assert.match(read("README.md"), /actions\/workflows\/ci\.yml\/badge\.svg\?branch=main/);
  assert.ok(tracked.includes(".github/workflows/ci.yml"), "the CI badge's workflow exists");
});

test("each created app's Built with Stackra block states the versions the app pins", () => {
  for (const [name, files] of PAGES.slice(1)) {
    const page = read(files.get("README.md"));
    if (!page.includes("<!-- Built with Stackra: start")) continue;
    const labels = new Set(badges(page).map(({ label }) => label));
    for (const label of ["built with", "Stackra CLI", "Node", "pnpm", "TypeScript"])
      assert.ok(labels.has(label), `${name} README has the ${label} badge`);
  }
});

test("every relative image, source and link of the template's front page is a tracked file", () => {
  // Markdown links are checked by the starter test's `namedPaths`; an `<img src>` to a missing file would otherwise
  // render as a broken image and fail nothing.
  const files = new Set(tracked);
  const missing = htmlTargets(read("README.md")).filter((path) => !files.has(path));
  assert.deepEqual(missing, []);
  assert.deepEqual(
    htmlTargets('<img src="a.png" /><source srcset="./b.png 2x, c.png" /><a href="https://x.y">'),
    ["a.png", "b.png", "c.png"],
  );
});
