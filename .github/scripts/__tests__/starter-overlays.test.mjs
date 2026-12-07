/**
 * Stackra file contract:
 * Purpose: tests of the starter profiles and .github/scripts/starter-overlays.mjs (STA-2877): the default `minimal`
 *          profile writes none of Figentra's furniture (no `.agents/` path but the agent guard, which every profile
 *          writes beside the settings hook that runs it) and none of the on-demand files
 *          (ON_DEMAND, which `full` writes), no file it writes names a file it left out, its permission settings keep
 *          every ask and deny guard of the root except the named Figentra ones and allow exactly the named rules, its launch files are what gen renders
 *          from its own runways (as `internal`'s are), its runway writes out all four environments and the main
 *          settings with nothing active that needs an account, the `internal` runway (its own copy) equals the
 *          root runway but for named lines, with the same
 *          driver choices in every environment, and its derived overlays match their root files; the docs app and
 *          the console are gone, no profile writes an `apps/` folder, `full` writes every other tracked path a
 *          profile may write, and no minimal file names the docs app; the opt-in
 *          `internal` profile keeps that setup but no licence, template brand images (only the Stackra banner and its
 *          notice, for the README's Built with Stackra block, owner 2026-12-04), changesets or package release
 *          (INTERNAL_LEFT_OUT), every root and tooling path is a deliberate choice, each
 *          transform removes what it names even from a reshaped file or refuses it, every profile's spelling
 *          words hold the created app's name and key once renamed, each profile's spelling list is what the script
 *          writes, every spelling list (the root's and each app's) holds, besides the Stackra vocabulary and the
 *          app's name, only words a file its check reads uses, sorted within each group and none twice, the
 *          spell script, the pre-commit hook and the pre-release gate check the same file types, and no
 *          file under `starter/` has a name core's
 *          `json-configs` check would flag, and no line of the minimal app names the engine (the service runtime)
 *          but the literals the pinned CLI, the engine or the permission rules need (ENGINE_NAME_ALLOWED). No
 *          profile writes this repository's own tooling (TEMPLATE_TOOLING) or a
 *          file that names it or the starter, each profile's root scripts start a tool it has on files it ships,
 *          its launch files name only its dev servers, `full`'s release workflow has no job that publishes this
 *          template, no Markdown table a profile writes holds a name the rename list changes, every transform
 *          throws when an anchor it edits is gone, and every hand-written minimal overlay has a test (the runway
 *          needs no account); no profile ships a file that is only a header. Every profile pins the engine as
 *          `stackra.engine` and its runway holds no `providers.encore` (both refused or deprecated by core 0.34.0).
 *          Each created app's README
 *          opens with its title and a Built with Stackra block whose images and links exist in that app, and
 *          its folder READMEs (services, packages, assets) come from short starter sources about the app. No
 *          profile writes `apps/` (owner, 2026-12-04): a minimal app's web console is a surface on Stackra's own line
 *          (`surfaces.console: stackra/console@0`, ADR 0515 decision 2, STA-3663) served from the console line package
 *          it installs, and an internal app is services only, whose front pages say there is no web console yet;
 *          neither names the engine.
 * Boundary: reads this checkout (git ls-files, stackra.starter.yaml, the root files and starter/); writes
 *           nothing. `stackra create` itself is covered by the CLI's own tests; the glob semantics here are the ones
 *           its `starterFiles` applies (Node `path.matchesGlob` on dot-stripped paths).
 * Runtime: node (`node --test ".github/scripts/__tests__/*.test.mjs"`, the `scripts` check of preview-gate.mjs)
 * Governing contract: Stackra ADR 0515 (decisions 5 and 6); STA-2877
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";

import { STARTER_OVERLAYS } from "../starter-overlays.mjs";

const {
  BRAND_MARKS,
  FURNITURE,
  INTERNAL_GUIDES,
  INTERNAL_LEFT_OUT,
  LATER_AGENT_PATHS,
  ON_DEMAND,
  OUTSIDE_MCP,
  OVERLAY_DIR,
  OVERLAY_SUFFIX,
  DERIVED,
  SPELLING_GROUPS,
  TEMPLATE_BRAND_IMAGES,
  TEMPLATE_TOOLING,
  UNUSED_ALLOWS,
  UNUSED_IN_APPS,
  deriveOverlays,
  edit,
  htmlTargets,
  matchesAny,
  overlaySource,
  profileFiles,
  readYamlSubset,
  sameOverlay,
  spelling,
  transforms,
} = STARTER_OVERLAYS;

/** The checkout's tracked files (the files `stackra create` reads from a template checkout or tarball). */
const tracked = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" })
  .split("\0")
  .filter((path) => path !== "" && existsSync(path));
const manifest = readYamlSubset(readFileSync("stackra.starter.yaml", "utf8"));
const read = (path) => readFileSync(path, "utf8");
const minimal = profileFiles(manifest, "minimal", tracked);
const internal = profileFiles(manifest, "internal", tracked);
const full = profileFiles(manifest, "full", tracked);

/** The paths where a repository keeps its tooling: the root files and the dot folders. */
const toolingPaths = tracked.filter((path) => !path.includes("/") || path.startsWith("."));

/**
 * What no profile writes for an app: the files `stackra create` never copies, and this repository's own workflow,
 * secret-scan fingerprints and agent guard corpus (its everyday commands; the guard and its test ship), which
 * `internal` and `full` exclude.
 */
const TEMPLATE_ONLY = new Set([
  "stackra.starter.yaml",
  "pnpm-lock.yaml",
  ".infisical.yaml",
  ".github/workflows/starter-create-smoke.yml",
  ".gitleaksignore",
  ".github/scripts/__tests__/agent-guard-corpus.mjs",
  // The check that every version a README badge states equals its source; it reads `starter/`.
  ".github/scripts/__tests__/readme-badges.test.mjs",
]);

/**
 * What no file of a minimal app may say: Figentra's own process and tools (the retired Figentra Flow, the Linear and
 * bot scripts, delegation, Figentra's build box, secrets repository, infrastructure repository and secrets vendor, and
 * the agent paths only Figentra's setup has) and the ids of Figentra's own issues and decisions, which the app's
 * developer cannot open (`STA-<n>`, `D16`, `stackra-<nn>`; an ADR number stays, the ADRs are published). Held here,
 * not in the script, so a transform cannot weaken the check it is judged by. The docs.stackra.figentra.com links
 * match none of them; the lower-case `infisical` of the settings guards is a command, not the vendor's name.
 */
const OUTSIDE_REFUSED = [
  "fflow",
  "Figentra Flow",
  ".flow/",
  "flow.config.json",
  /figentra (agents|linear|delegate|bot)\b/,
  "pnpm linear",
  /\bbot(?::gh|:git|:token|-token)/,
  "linear.app",
  "linear-release",
  ".agents/agents/",
  // Of `.agents/hooks/`, only the agent guard reaches an app.
  /\.agents\/hooks\/(?!guard\.mjs\b)/,
  ".agents/reference/",
  "ci-box",
  "on the box",
  "box run",
  "STA-2064",
  "figentra/sta-",
  "figentra/secrets",
  "figentra/infra",
  "Infisical",
  /\bSTA-\d/,
  /\bD16\b/,
  /\bstackra-\d{2}\b/,
];

/** A minimal app's file, as the profile writes it. */
const text = (path) => read(minimal.get(path));

/** What an install or `stackra gen` writes in an app: named in its pages, carried by no profile. */
const GENERATED = new Set([".stackra", ".mcp.json", "pnpm-lock.yaml"]);

/**
 * What the app's pages tell its developer to create when it is needed, so no profile ships it: the dependency scan's
 * ignore file, written once an advisory must wait (UNUSED_IN_APPS).
 */
const ADDED_WHEN_NEEDED = new Set(["osv-scanner.toml"]);

/**
 * The repository paths a Markdown page names: a backticked token shaped like a path (a dot file, a path with a
 * slash, or a file name with a config or source extension) and every relative link target.
 */
function namedPaths(markdown) {
  const paths = new Set();
  for (const [, code] of markdown.matchAll(/`([^`\n]+)`/g))
    if (
      /^[\w.@-]+(?:\/[\w.@-]+)*\/?$/.test(code) &&
      /^\.|\/|\.(?:md|ya?ml|jsonc?|json5|toml|ts|mjs)$/.test(code)
    )
      paths.add(code);
  for (const [, target] of markdown.matchAll(/\]\((?!https?:|#)([^)#\s]+)/g)) paths.add(target);
  return [...paths];
}

/**
 * Whether a minimal app has the path: a file it writes, a folder of one (from the root, or a group folder inside a
 * member such as `actions/`), a file name one of its members has, something an install or gen writes, or a file the
 * pages say to add when it is needed.
 */
function inApp(named) {
  const path = named.replace(/\/$/, "");
  if (GENERATED.has(path) || ADDED_WHEN_NEEDED.has(path)) return true;
  return [...minimal.keys()].some(
    (file) =>
      file === path ||
      file.startsWith(`${path}/`) ||
      file.endsWith(`/${path}`) ||
      file.includes(`/${path}/`),
  );
}

/** The server names of an .mcp.yaml. */
const servers = (yaml) =>
  [...yaml.matchAll(/^ {2}([A-Za-z0-9_-]+):\s*$/gm)].map((match) => match[1]);

/** One server's entry of an .mcp.yaml, its lines as written. */
const entry = (yaml, name) => new RegExp(`^ {2}${name}:\\n(?: {4}.*\\n)+`, "m").exec(yaml)?.[0];

test("the default profile is minimal and every profile is a filter with existing overlay sources", () => {
  assert.equal(manifest.version, 1);
  assert.deepEqual(Object.keys(manifest.profiles).toSorted(), ["full", "internal", "minimal"]);
  for (const [name, profile] of Object.entries(manifest.profiles)) {
    assert.ok(Array.isArray(profile.include) && profile.include.length > 0, `${name} has includes`);
    for (const [target, source] of Object.entries(profile.overlay ?? {})) {
      // `internal` has the minimal app's members, so it also takes the minimal app's launch files. Its runway is its
      // own copy, because its deploy workflow reads deploy settings the minimal app does not carry.
      assert.ok(
        source.startsWith(`starter/${name}/`) ||
          (name === "internal" && source.startsWith("starter/minimal/")),
        `${name} overlay ${target} lives under starter/${name}/`,
      );
      assert.ok(tracked.includes(source), `${name} overlay ${target}: ${source} is tracked`);
    }
  }
  // Every derived overlay is the profile's overlay for its target, and every file under starter/ is an overlay.
  for (const overlay of deriveOverlays(read))
    assert.equal(
      manifest.profiles[overlay.profile].overlay?.[overlay.path],
      overlay.source,
      `${overlay.profile} takes ${overlay.path} from ${overlay.source}`,
    );
  const sources = new Set(
    Object.values(manifest.profiles).flatMap((profile) => Object.values(profile.overlay ?? {})),
  );
  assert.deepEqual(
    tracked.filter((path) => path.startsWith("starter/") && !sources.has(path)),
    [],
    "no file under starter/ is left unused",
  );
});

test("the minimal profile writes none of Figentra's furniture", () => {
  const furniture = [...minimal.keys()].filter((path) => matchesAny(path, FURNITURE));
  assert.deepEqual(furniture, []);
  for (const path of [
    ".github/CODEOWNERS",
    ".github/workflows/catalog-latest.yml",
    ".github/workflows/deploy.yml",
    ".github/workflows/release.yml",
    ".github/actions/registry-auth/action.yml",
    ".agents/agents/git-steward.md",
    "opencode.jsonc",
  ]) {
    assert.ok(tracked.includes(path), `${path} is still in the template`);
    assert.ok(!minimal.has(path), `minimal never writes ${path}`);
  }
});

test("the minimal profile replaces each root file that carries Figentra's setup with its outside copy", () => {
  for (const path of [
    "package.json",
    "pnpm-workspace.yaml",
    ".npmrc",
    ".mcp.yaml",
    ".claude/settings.json",
    "lefthook.yml",
    ".github/workflows/ci.yml",
    "README.md",
  ])
    assert.equal(
      minimal.get(path),
      overlaySource("starter/minimal", path),
      `${path} comes from starter/minimal/`,
    );
});

/**
 * Whether core's `json-configs` check (`stackra validate`, @stackra/repo-checks) could flag a path under `starter/`.
 * Stricter than the check: of its MUST_STAY_JSON names, only package.json is allowed below the root here, and no
 * `.jsonc` is (its MUST_STAY_JSONC names other than turbo.jsonc and wrangler.jsonc are anchored at the root).
 */
const flaggedByJsonConfigs = (path) =>
  (path.endsWith(".json") && !/(^|\/)package\.json$/.test(path)) || path.endsWith(".jsonc");

test("no file under starter/ is one core's json-configs check would flag", () => {
  assert.deepEqual(
    tracked.filter((path) => path.startsWith("starter/") && flaggedByJsonConfigs(path)),
    [],
  );
  // A JSON or JSONC overlay source takes the suffix; package.json keeps its name.
  assert.equal(OVERLAY_SUFFIX, ".overlay");
  for (const path of [
    ".claude/launch.json",
    ".vscode/tasks.json",
    ".oxfmtrc.jsonc",
    "package.json",
  ])
    assert.ok(!flaggedByJsonConfigs(overlaySource("starter/minimal", path)), path);
  assert.equal(overlaySource("starter/minimal", "package.json"), "starter/minimal/package.json");
  for (const path of ["starter/minimal/.claude/launch.json", "starter/x/.oxlintrc.jsonc"])
    assert.ok(flaggedByJsonConfigs(path), `${path} would be flagged`);
});

/**
 * A settings file without its ask and deny lists: the guards name Figentra's bot, Linear and secrets tools on
 * purpose, so a scan for Figentra's process reads every other key.
 */
const outsideGuards = (body) => {
  const { permissions = {}, ...rest } = JSON.parse(body);
  const { ask: _ask, deny: _deny, ...kept } = permissions;
  return JSON.stringify({ ...rest, permissions: kept }, null, 2);
};

/** The one allow naming Figentra that a minimal app keeps: the framework's public docs host (owner, 2026-12-04). */
const DOCS_ALLOW = "WebFetch(domain:docs.stackra.figentra.com)";

test("the app the minimal profile writes holds no Figentra registry scope, Flow, code owner or bot", () => {
  const pkg = JSON.parse(text("package.json"));
  assert.equal(pkg.devDependencies["@figentra-oss/flow"], undefined);
  assert.ok(!JSON.stringify(pkg).includes("fflow"));
  assert.doesNotMatch(text(".npmrc"), /@figentra/);
  assert.match(text(".npmrc"), /^@stackra:registry=/m);
  assert.doesNotMatch(text("pnpm-workspace.yaml"), /@figentra-oss|"@figentra\/\*"/);
  assert.doesNotMatch(text(".github/workflows/ci.yml"), /registry-auth|id-token|figentra\/secrets/);
  assert.doesNotMatch(text("lefthook.yml"), /fflow|@figentra-oss/);
  const settings = JSON.parse(text(".claude/settings.json"));
  // Its hooks run the agent guard, as the root's do: once in exec form and once in shell form.
  assert.deepEqual(settings.hooks, JSON.parse(read(".claude/settings.json")).hooks);
  const guardEntries = settings.hooks.PreToolUse.flatMap((g) => g.hooks);
  assert.deepEqual(
    guardEntries.map((h) => [h.command, h.args?.length ?? 0, h.onFailure]),
    [
      ["node", 1, "block"],
      ['command node "$CLAUDE_PROJECT_DIR/.agents/hooks/guard.mjs" || exit 2', 0, "block"],
    ],
  );
  assert.equal(settings.env.GIT_AUTHOR_NAME, undefined);
  assert.doesNotMatch(
    outsideGuards(text(".claude/settings.json")).replace(`"${DOCS_ALLOW}"`, ""),
    /figentra|stackra-bot|fflow/i,
  );
  for (const path of ["README.md", "AGENTS.md"])
    assert.doesNotMatch(
      text(path),
      /fflow|Figentra Flow|CODEOWNERS|figentra-usr|ci-box|--admin/,
      path,
    );
  for (const path of minimal.values())
    assert.doesNotMatch(read(path), /figentra-usr/, `${path} names no Figentra code owner`);
});

test("every file the minimal profile writes, overlays included, is free of Figentra's process and tools", () => {
  const found = [];
  for (const [target, source] of minimal) {
    const bytes = readFileSync(source);
    if (bytes.includes(0)) continue;
    // Only the settings' ask and deny guards may name Figentra's tools; every other line of it is scanned.
    const body =
      target === ".claude/settings.json"
        ? outsideGuards(bytes.toString("utf8"))
        : bytes.toString("utf8");
    for (const [index, line] of body.split("\n").entries()) {
      const hit = OUTSIDE_REFUSED.find((pattern) =>
        typeof pattern === "string" ? line.includes(pattern) : pattern.test(line),
      );
      if (hit !== undefined) found.push(`${target}:${index + 1} ${String(hit)}`);
    }
  }
  assert.deepEqual(found, []);
});

test("a minimal app has no path under .agents/ but the agent guard", () => {
  assert.deepEqual(
    [...minimal.keys()].filter((path) => path.startsWith(".agents/")),
    [".agents/hooks/guard.mjs"],
  );
  assert.deepEqual(
    tracked.filter((path) => path.startsWith(`${OVERLAY_DIR}/.agents/`)),
    [],
    "no agent overlay is left under starter/minimal/",
  );
  // The template and the opt-in profiles keep the agent setup.
  for (const path of [".agents/rules/tenancy.md", ".agents/skills/backend-errors/SKILL.md"]) {
    assert.ok(tracked.includes(path), `${path} is still in the template`);
    assert.equal(internal.get(path), path, `internal writes ${path}`);
    assert.equal(full.get(path), path, `full writes ${path}`);
  }
});

test("every profile writes the agent guard its settings hook runs, and the OpenCode plugin with opencode.jsonc", () => {
  for (const [name, files] of [
    ["minimal", minimal],
    ["internal", internal],
    ["full", full],
  ]) {
    const settings = JSON.parse(read(files.get(".claude/settings.json")));
    // A hook in exec form names its script in `args`, a shell-form one in `command`.
    const commands = Object.values(settings.hooks ?? {}).flatMap((groups) =>
      groups.flatMap((group) =>
        group.hooks.map((hook) => [hook.command, ...(hook.args ?? [])].join(" ")),
      ),
    );
    assert.ok(commands.length > 0, `${name}: the settings carry the guard's hook`);
    for (const command of commands) {
      const script = /\$\{?CLAUDE_PROJECT_DIR\}?\/([^"\s]+)/.exec(command)?.[1];
      assert.ok(script !== undefined, `${name}: ${command} runs a project file`);
      assert.ok(files.has(script), `${name} writes ${script}, which its hook runs`);
      assert.ok(existsSync(files.get(script)), `${script} is in the template`);
    }
    // The OpenCode plugin goes wherever its configuration goes, and nowhere else.
    assert.equal(
      files.has(".opencode/plugins/guard/index.mjs"),
      files.has("opencode.jsonc"),
      `${name}: the OpenCode plugin and opencode.jsonc go together`,
    );
  }
  assert.ok(internal.has("opencode.jsonc") && full.has("opencode.jsonc"));
});

test("the minimal app's agent entry is its own AGENTS.md, pointing at the docs and the MCP server", () => {
  for (const path of ["AGENTS.md", "CLAUDE.md"])
    assert.equal(
      minimal.get(path),
      `starter/minimal/${path}`,
      `${path} comes from starter/minimal/`,
    );
  // The app's own short entry: its facts and where the framework's rules are, not the programming model's text.
  const agents = text("AGENTS.md");
  assert.match(agents, /^## Rules$/m);
  assert.match(agents, /Stackra docs/);
  assert.match(agents, /Stackra MCP server/);
  assert.doesNotMatch(agents, /^## Grammar$|^## How work flows$|owner decision|\.agents\//m);
  assert.ok(agents.split("\n").length < 120, "AGENTS.md stays short");
  // The root's file header, then the import line; no spelling or formatter guard.
  assert.match(text("CLAUDE.md"), /^<!--\nStackra file contract:\n[\s\S]*\n-->\n\n@AGENTS\.md\n$/);
  assert.doesNotMatch(text("CLAUDE.md"), /cspell|prettier-ignore/);
});

test("the app's front pages pass its own checks and name only paths the app has", () => {
  for (const page of ["README.md", "AGENTS.md"]) {
    // The app's formatter and spell checker read both, so neither carries a guard that switches one off.
    assert.doesNotMatch(text(page), /cspell:disable|prettier-ignore/, `${page} has no guard`);
    for (const path of namedPaths(text(page)))
      assert.ok(inApp(path), `${page} names ${path}, which a minimal app does not have`);
  }
  // The engine stays hidden from a created app (owner's ruling, 2026-12-04): its README names the API's address
  // only, never the engine or its dev dashboard (the runway's `dashboard` port is the engine's setting, not a page).
  // The template's own front page follows the same rule, and the full app's copies its sections. The member READMEs
  // are `stackra new`'s own text (core's), so only the root page is held here.
  for (const [name, path] of [
    ["template", "README.md"],
    ["minimal", minimal.get("README.md")],
    ["internal", internal.get("README.md")],
    ["full", full.get("README.md")],
  ])
    assert.doesNotMatch(read(path), /encore|dashboard|:9400/i, `${name} README.md`);
  assert.deepEqual(
    namedPaths("`a/b.ts` `--no-verify` `pnpm x` [l](docs/x.md#y) [e](https://x.y/z)"),
    ["a/b.ts", "docs/x.md"],
  );
});

test("the minimal Quality Gate runs both test tiers, reads no credential and says nothing of Figentra's build box", () => {
  const ci = text(".github/workflows/ci.yml");
  for (const [name, task] of [
    ["Test", "test"],
    ["Integration tests", "test:int"],
  ])
    assert.match(
      ci,
      new RegExp(
        `^ {6}- name: ${name}\\n {8}if: steps\\.registry\\.outputs\\.published == 'true'.*\\n(?: {8}.*\\n)*? {8}run: pnpm exec turbo run ${task} \\$\\{AFFECTED:\\+--affected\\}\\n`,
        "m",
      ),
    );
  assert.doesNotMatch(ci, /STA-2064|on the box|ci-box|testbed/);
  assert.doesNotMatch(ci, /registry-auth|id-token|secrets\./);
  assert.match(ci, /^ {8}run: node \.github\/scripts\/registry-probe\.mjs$/m);
  // The gate's steps name these scripts, so the app has them.
  for (const path of [
    ".github/scripts/registry-probe.mjs",
    ".github/scripts/preview-gate.mjs",
    ".github/scripts/test-tiers.mjs",
  ])
    assert.equal(minimal.get(path), path, `minimal writes ${path}`);
  assert.throws(
    () => transforms.ciWorkflow(`${read(".github/workflows/ci.yml")}# tests run on the box\n`),
    /on the box/,
  );
  // The ruleset and the example drift check are not in the app, so its gate names neither.
  assert.ok(!ci.includes(".github/rulesets"), "ci.yml names no ruleset file");
  assert.doesNotMatch(ci, /example[ -]drift/);
  assert.ok(!minimal.has(".github/scripts/example-drift.mjs"));
  assert.deepEqual(
    [...minimal.keys()].filter((path) => path.startsWith(".github/rulesets/")),
    [],
  );
  assert.throws(
    () =>
      transforms.ciWorkflow(`${read(".github/workflows/ci.yml")}# run the example drift check\n`),
    /ci\.yml.*example drift/,
  );
});

test("the minimal app's MCP server is Stackra's own, its entry exactly as the root has it", () => {
  const outside = read(minimal.get(".mcp.yaml"));
  assert.deepEqual(OUTSIDE_MCP, ["stackra"]);
  assert.deepEqual(servers(outside), OUTSIDE_MCP);
  assert.ok(entry(read(".mcp.yaml"), "stackra") !== undefined);
  assert.equal(entry(outside, "stackra"), entry(read(".mcp.yaml"), "stackra"));
});

test("the derived overlays match their root files (run node .github/scripts/starter-overlays.mjs)", () => {
  for (const overlay of deriveOverlays(read))
    assert.ok(
      sameOverlay(existsSync(overlay.source) ? read(overlay.source) : undefined, overlay),
      `${overlay.source} is stale`,
    );
});

test("every root and tooling path is a choice: written by minimal, furniture, on demand, unused or template-only", () => {
  const undecided = toolingPaths.filter(
    (path) =>
      !minimal.has(path) &&
      !matchesAny(path, FURNITURE) &&
      !matchesAny(path, ON_DEMAND) &&
      !matchesAny(path, UNUSED_IN_APPS) &&
      !TEMPLATE_ONLY.has(path),
  );
  assert.deepEqual(undecided, []);
});

test("what a minimal app adds when it needs it is in the template, written by full and never by minimal", () => {
  for (const glob of ON_DEMAND) {
    const matched = tracked.filter((path) => matchesAny(path, [glob]));
    // A glob that matches nothing is a stale entry.
    assert.ok(matched.length > 0, `${glob} matches a tracked file`);
    for (const path of matched) {
      assert.ok(!minimal.has(path), `minimal never writes ${path}`);
      assert.equal(full.get(path), path, `full writes ${path}`);
    }
  }
});

/**
 * Strings that name a file the minimal profile leaves out (the template guide, llms.txt, the drift check, the docs
 * app, changesets, the pull request template, the ruleset, the agent setup). No file a minimal app gets may hold one.
 */
const LEFT_OUT = [
  "template-guide",
  "llms.txt",
  "example-drift",
  "apps/docs",
  "pnpm changeset",
  "pull_request_template",
  ".github/rulesets",
  ".agents/",
];

/**
 * The hits the minimal profile keeps on purpose, `<path> <string>` to its reason: a file that is byte for byte what
 * core's `stackra new` writes (never hand-edited; none today), a guard that names a command, not a file, or an
 * ignore entry for a folder the app may add later (each such entry is one of LATER_AGENT_PATHS, checked below).
 */
const LEFT_OUT_EXCEPTIONS = new Map([
  [
    ".claude/settings.json pnpm changeset",
    "the ask and deny rules on changeset commands guard a tool the app may add (ON_DEMAND), so they stay",
  ],
  [
    "lefthook.yml .agents/",
    "oxlint skips a skill `stackra add` installs under .agents/skills/ later, as it is not the app's code",
  ],
  [
    ".oxfmtrc.jsonc .agents/",
    "oxfmt keeps the width of a rule or skill the app adds under .agents/ later",
  ],
  [
    ".oxlintrc.jsonc .agents/",
    "oxlint skips a skill `stackra add` installs under .agents/skills/ later, as it is not the app's code",
  ],
  [".claude/settings.json .agents/", "the hook runs the agent guard, which the profile writes"],
  ["cspell.config.yaml .agents/", "the agent guard's words are known in the guard only"],
  [".agents/hooks/guard.mjs .agents/", "the guard names its own path among the files it protects"],
  [".github/scripts/__tests__/agent-guard.test.mjs .agents/", "the guard's test imports the guard"],
  [
    ".github/scripts/__tests__/agent-guard.test.mjs pnpm changeset",
    "the guard's test checks that a wrapped `changeset version` is refused, a command, not a file",
  ],
]);

test("no file a minimal app gets names a file the profile left out", () => {
  const found = [];
  for (const [target, source] of minimal) {
    const bytes = readFileSync(source);
    if (bytes.includes(0)) continue;
    const body = bytes.toString("utf8");
    for (const piece of LEFT_OUT)
      if (body.includes(piece) && !LEFT_OUT_EXCEPTIONS.has(`${target} ${piece}`))
        found.push(`${target}: ${piece}`);
  }
  assert.deepEqual(found, []);
  // Each exception is still needed, so the map cannot go stale.
  for (const key of LEFT_OUT_EXCEPTIONS.keys()) {
    const at = key.indexOf(" ");
    const [target, piece] = [key.slice(0, at), key.slice(at + 1)];
    assert.ok(minimal.has(target) && text(target).includes(piece), `${key} is still a hit`);
  }
});

test("the minimal app's package.json has no release tooling or drift check, and no licence yet", () => {
  const pkg = JSON.parse(text("package.json"));
  assert.deepEqual(
    Object.keys(pkg.scripts).filter((name) => name.startsWith("changeset")),
    [],
  );
  assert.equal(pkg.scripts.validate, "stackra validate");
  assert.equal(pkg.license, "UNLICENSED");
  assert.deepEqual(
    Object.keys(pkg.devDependencies).filter((name) => name.startsWith("@changesets/")),
    [],
  );
});

/** The configuration names of a launch file. */
const launchNames = (json) => JSON.parse(json).configurations.map((config) => config.name);

/** The `dev: ` task labels of a tasks file (its leading `//` header lines skipped). */
const devTasks = (source) =>
  JSON.parse(source.replaceAll(/^\/\/.*$/gm, ""))
    .tasks.map((task) => task.label)
    .filter((label) => label.startsWith("dev: "));

test("the minimal app's launch files are the dev servers of the members it has, as gen renders them", () => {
  // gen renders one configuration per root-runway surface and per app member with a dev port, and leaves services
  // out. A minimal app has one surface, the console (ADR 0515 decision 2, STA-3663), and no app member (no profile
  // has `apps/`; owner, 2026-12-04), so it lists the console's: the root's `surface-console` entry and its task.
  assert.match(read(minimal.get("runway.yaml")), /^surfaces:\n(?: {2}#.*\n)* {2}console:/m);
  assert.deepEqual(
    [...minimal.keys()].filter((path) => path.startsWith("apps/")),
    [],
    "no app member",
  );
  assert.deepEqual(launchNames(text(".claude/launch.json")), ["surface-console"]);
  assert.deepEqual(devTasks(text(".vscode/tasks.json")), ["dev: surface-console"]);
  // gen at the pinned CLI leaves services out of the launch file and rewrites a hand-written entry (`gen --check`
  // fails on it), so the agent entry says how an agent starts the API and where it answers instead (owner,
  // 2026-12-04).
  assert.match(
    text("AGENTS.md"),
    /An agent starts the app with `pnpm dev` and calls the API at <http:\/\/localhost:4000>/,
  );
  // Nothing in either file filters a member: no build or dev command for a package the app lacks.
  for (const path of [".claude/launch.json", ".vscode/tasks.json"])
    assert.doesNotMatch(text(path), /--filter[= ]/, `${path} filters no member`);
  // `internal` has the same members but no surface (its own runway), so its own two files list no dev server.
  for (const path of [".claude/launch.json", ".vscode/tasks.json"])
    assert.equal(internal.get(path), overlaySource("starter/internal", path), `internal: ${path}`);
  assert.deepEqual(launchNames(read(internal.get(".claude/launch.json"))), []);
  assert.deepEqual(devTasks(read(internal.get(".vscode/tasks.json"))), []);
  // A profile's dev server the root file lacks is refused, not dropped.
  assert.throws(
    () => transforms.launchJson(JSON.stringify({ version: "0.0.1", configurations: [] }), ["api"]),
    /launch\.json: no configuration for api/,
  );
  assert.throws(
    () => transforms.vscodeTasks('// header\n{ "version": "2.0.0", "tasks": [] }\n', ["api"]),
    /tasks\.json: no task dev: api/,
  );
});

/**
 * The driver choices of each environment's `defaults.service.config` in a root runway, as `path: value` entries by
 * environment. Read as text (the YAML subset reader refuses the flow lists the runway has): the block sits under the
 * environment's `defaults:` and `service:` and holds one entry per leaf, its path the keys above it.
 */
function serviceConfigs(yaml) {
  const configs = {};
  let section;
  let env;
  let inConfig = false;
  const path = [];
  for (const line of yaml.split("\n")) {
    const code = line.replace(/(^|\s)#.*$/, "");
    if (code.trim() === "") continue;
    const indent = code.length - code.trimStart().length;
    if (indent === 0) section = code.trim();
    if (section !== "environments:") continue;
    if (indent === 2) env = code.trim().replace(/:$/, "");
    if (indent <= 8) inConfig = indent === 8 && code.trim() === "config:";
    if (!inConfig || indent < 10) continue;
    const [, key, value] = /^\s*([\w.]+):\s*(.*)$/.exec(code);
    path.length = (indent - 10) / 2;
    if (value === "") path.push(key);
    else (configs[env] ??= {})[[...path, key].join(".")] = value;
  }
  return configs;
}

/**
 * The minimal profile's hand-written overlays (the rest are derived by the script), each with the tests that hold it:
 * a new one fails here until it has a test of its own.
 */
const HAND_WRITTEN = {
  "README.md": "the front pages pass the app's checks and name only paths it has",
  "AGENTS.md": "the agent entry points at the docs and the MCP server",
  ".npmrc": "the Stackra scopes only",
  "runway.yaml": "every environment and the main settings, and nothing that needs an account",
  "services/README.md": "the folder READMEs are short, about the app, and name only what it has",
  "assets/README.md": "the folder READMEs are short, about the app, and name only what it has",
};

test("the minimal app's console is a surface on Stackra's line, served from the package it installs", () => {
  // ADR 0515 decision 2 (STA-3663): one root runway entry, on by default; the line released with core 0.34.0
  // (`@stackra/stackra-console`), so decision 6's "no web console yet" no longer holds for the minimal profile.
  const runway = read(minimal.get("runway.yaml"));
  assert.match(
    runway,
    /^surfaces:\n(?: {2}#.*\n)*  console:\n(?: {4}#.*\n)* {4}shell: stackra\/console@0\n(?: {4}#.*\n)* {4}delivery: static\n/m,
  );
  assert.doesNotMatch(runway, /^mobile:/m, "no mobile app");
  const pkg = JSON.parse(read(minimal.get("package.json")));
  assert.equal(pkg.devDependencies["@stackra/stackra-console"], "catalog:stackra");
  // The catalog holds the line at the version of the rest of `stackra`, in the root and the minimal copy alike.
  for (const path of ["pnpm-workspace.yaml", minimal.get("pnpm-workspace.yaml")])
    assert.match(read(path), /^ {4}"@stackra\/stackra-console": 0\.34\.0$/m, path);
  // The template itself names no `stackra/*` surface, so its own package.json does not install the line.
  assert.equal(
    JSON.parse(read("package.json")).devDependencies?.["@stackra/stackra-console"],
    undefined,
  );
  const readme = read(minimal.get("README.md"));
  assert.match(readme, /`pnpm exec stackra dev --surface console` serves it/);
  assert.doesNotMatch(readme, /no web console/);
  assert.match(read(minimal.get("AGENTS.md")), /a web console\s+that is a surface, not a member/);
});

test("a minimal or internal app's front pages point at the API, and an internal one has no web console yet", () => {
  // No profile has `apps/` (owner, 2026-12-04). The pages say so plainly and point at the API on 4000; the engine stays
  // hidden from a created app (owner's ruling), so the new sentences name no engine and send the reader to no engine
  // dashboard, and they name no CLI command the pinned version lacks (`stackra dev token` was not in 0.33.0; 0.34.0 has it as
  // `stackra dev:token`, which the pages still leave out). Only the minimal app has the console surface (STA-3663).
  for (const [name, files] of [
    ["minimal", minimal],
    ["internal", internal],
  ]) {
    const readme = read(files.get("README.md"));
    if (name === "internal")
      assert.match(
        readme,
        /no web console yet: Stackra will serve the console from a published shell/,
        name,
      );
    assert.match(readme, /<http:\/\/localhost:4000>/, `${name}: the API's address`);
    // `pnpm dev` signs a developer in on their machine (STA-2795, STA-2810): the page says so and sends the reader to
    // the example service's README for the call, instead of saying there is no local sign-in.
    assert.match(
      readme,
      /signs you in on this machine[\s\S]*?`services\/example\/README\.md` shows a call to the `notes` routes/,
      `${name}: where the local call is shown`,
    );
    assert.doesNotMatch(readme, /no local sign-in/, `${name}: the local sign-in exists`);
    assert.doesNotMatch(
      readme,
      /3710|9400|apps\/console|dashboard|Encore|dev token/,
      `${name} README`,
    );
    const agents = read(files.get("AGENTS.md"));
    if (name === "internal") assert.match(agents, /no web console\s+yet/, `${name} AGENTS.md`);
    // Not the backticked path: the override examples' sample paths may keep it.
    assert.doesNotMatch(agents, /`apps\/console`|the console and the API/, `${name} AGENTS.md`);
  }
  // The minimal agent entry (starter/minimal/AGENTS.md, hand-written) says how an agent signs a call in, and that the
  // token works under `pnpm dev` only. The internal one is derived from the root AGENTS.md (`internalAgents`), which
  // has no dev-server paragraph to carry the line, so only the minimal profile is held to it.
  assert.match(
    read(minimal.get("AGENTS.md")),
    /`authorization: Bearer \$\(pnpm exec stackra dev token\)`[\s\S]*?only `pnpm dev` accepts and no\s+deployed service does/,
    "minimal AGENTS.md: the local sign-in",
  );
});

test("the example service's README calls the notes routes locally the way the CLI and the schema accept", () => {
  // `stackra dev` accepts a dev token (`stackra dev token`, STA-2795) and the generated boot gives the seeded dev user
  // owner at the scope root (`seedDevOwner`, STA-2810), so the page shows a real call. Every profile ships it as it is.
  for (const [name, files] of [
    ["minimal", minimal],
    ["internal", internal],
    ["full", full],
  ])
    assert.equal(
      files.get("services/example/README.md"),
      "services/example/README.md",
      `${name} ships the example service's README`,
    );
  const readme = read("services/example/README.md");
  const section = /^## Call it locally\n([\s\S]*?)^## /m.exec(readme)?.[1];
  assert.ok(section, "the README has a Call it locally section");
  assert.doesNotMatch(section, /no local sign-in/);
  // The token comes from the app's own CLI (a dev dependency, so `pnpm exec`), and the calls go through the gateway.
  assert.match(section, /^TOKEN=\$\(pnpm exec stackra dev token\)$/m);
  assert.match(section, /^curl -X POST http:\/\/localhost:4000\/app\/notes \\$/m);
  assert.match(
    section,
    /^curl http:\/\/localhost:4000\/app\/notes -H "authorization: Bearer \$TOKEN"$/m,
  );
  // The create carries the key `notes.note.create@1` requires, and its body is `CreateNoteInput`'s fields: a title
  // and a text, never a field the schema does not have.
  assert.match(section, /-H "Idempotency-Key: [^"]+"/);
  const body = /-d '([^']+)'/.exec(section)?.[1];
  assert.ok(body, "the create sends a JSON body");
  const note = JSON.parse(body);
  assert.deepEqual(Object.keys(note).sort(), ["body", "title"]);
  assert.ok(note.title.length >= 1 && note.title.length <= 120, "the title is 1 to 120 characters");
  // Dev only: the page says a deployed service refuses the token and seeds no role.
  assert.match(section, /A deployed service refuses dev tokens and never seeds the role/);
});

/**
 * The folder READMEs each profile writes from its own hand-written source: the pages a person lands on in a created
 * app, which say what the folder holds today, how the pinned CLI adds to it and where the docs are, instead of the
 * template's own text on the programming model (ADR numbers, build tools, folders the app does not have).
 */
const FOLDER_READMES = {
  minimal: ["services/README.md", "assets/README.md"],
  internal: ["services/README.md", "assets/README.md"],
  full: ["services/README.md", "packages/README.md", "assets/README.md"],
};

test("the folder READMEs are short, about the app, and name only what it has", () => {
  for (const [name, files] of PROFILES) {
    // Every folder README the profile writes comes from a starter source, so none is the template's own text.
    const written = [...files.keys()].filter((target) =>
      /^(apps|services|packages|assets)\/README\.md$/.test(target),
    );
    for (const target of written)
      assert.ok(FOLDER_READMES[name].includes(target), `${name} ${target} has a starter source`);
    for (const path of FOLDER_READMES[name]) {
      const source = files.get(path);
      assert.equal(
        source,
        `starter/${name === "internal" ? "minimal" : name}/${path}`,
        `${name} ${path}`,
      );
      const page = read(source);
      assert.match(page, /^<!--\nStackra file contract:\nPurpose: /, `${name} ${path}: the header`);
      assert.ok(page.split("\n").length < 45, `${name} ${path} stays short`);
      assert.match(
        page,
        /\(https:\/\/docs\.stackra\.figentra\.com\)/,
        `${name} ${path}: the docs link`,
      );
      // The template's own vocabulary stays in the template: no ADR number in the body, no build tool.
      const body = page.replace(/^<!--[\s\S]*?-->\n/, "");
      assert.doesNotMatch(
        body,
        /\bADR\b|Expo|Metro|Wrangler|electron-builder|#stackra\//,
        `${name} ${path}`,
      );
      // Every path it names (backticked or linked) is in the app: a file, a folder of one, or a file name one of
      // its members has (a new member gets the same files), as `inApp` reads it for the minimal front pages.
      for (const named of namedPaths(page)) {
        const want = named.replace(/\/$/, "");
        assert.ok(
          [...files.keys()].some(
            (file) =>
              file === want ||
              file.startsWith(`${want}/`) ||
              file.endsWith(`/${want}`) ||
              file.includes(`/${want}/`),
          ),
          `${name} ${path} names ${named}, which the app does not have`,
        );
      }
      // A command it gives is one the app's package.json has.
      for (const [, script] of page.matchAll(/^pnpm (\w[\w:-]*) /gm))
        assert.ok(
          script in JSON.parse(read(files.get("package.json"))).scripts,
          `${name} ${path}: pnpm ${script}`,
        );
    }
  }
});

test("every hand-written overlay of the minimal profile has a test", () => {
  // The spelling list is derived too, by spellingOverlays rather than DERIVED.
  const derived = new Set([
    ...DERIVED.filter(({ profile = "minimal" }) => profile === "minimal").map(({ path }) => path),
    "cspell.config.yaml",
  ]);
  const handWritten = Object.keys(manifest.profiles.minimal.overlay).filter(
    (target) => !derived.has(target),
  );
  assert.deepEqual(handWritten.toSorted(), Object.keys(HAND_WRITTEN).toSorted());
});

test("no profile ships a file that is only a header, and the docs say how to add the scan's ignore file", () => {
  // Owner, 2026-12-04: no file that is only a header. Every TOML or YAML file a profile writes has a line besides its
  // comments; the template's osv-scanner.toml has none, so no profile writes it (UNUSED_IN_APPS). The scanner reads
  // the file next to the lockfile only when it exists, and CI's scan names no config, so it runs the same without it.
  for (const [name, files] of PROFILES)
    for (const [target, source] of files)
      if (/\.(toml|ya?ml)$/.test(target))
        assert.ok(
          read(source)
            .split("\n")
            .some((line) => line.trim() !== "" && !/^\s*#/.test(line)),
          `${name}: ${target} is more than a header`,
        );
  assert.doesNotMatch(
    read("osv-scanner.toml"),
    /^\s*\[\[/m,
    "the template ignores no advisory either",
  );
  for (const [name, files] of PROFILES)
    assert.ok(!files.has("osv-scanner.toml"), `${name}: no empty ignore file`);
  assert.match(
    text(".github/workflows/ci.yml"),
    /osv-scanner scan source --lockfile=pnpm-lock\.yaml$/m,
  );
  // Where a developer looks for it: the README of a minimal or internal app, and SECURITY.md where a profile ships it.
  for (const [name, files] of [
    ["minimal", minimal],
    ["internal", internal],
  ])
    assert.match(
      read(files.get("README.md")),
      /\[\[IgnoredVulns\]\]\nid = .*\nignoreUntil = .*\nreason = /,
      name,
    );
  for (const files of [internal, full])
    assert.match(read(files.get("SECURITY.md")), /`ignoreUntil` as a date/);
});

/** The lines of a runway without comments, blank lines and the given top-level blocks. */
const runwayLines = (yaml, without = []) => {
  const lines = [];
  let skip = false;
  for (const line of yaml.split("\n")) {
    if (/^\S/.test(line)) skip = without.some((key) => line.startsWith(`${key}:`));
    if (!skip && line.trim() !== "" && !/^\s*#/.test(line)) lines.push(line.replace(/\s+#.*$/, ""));
  }
  return lines;
};

/** The lines in `a` that `b` lacks, counted (a multiset difference). */
const linesOnlyIn = (a, b) => {
  const left = [...b];
  return a.filter((line) => {
    const at = left.indexOf(line);
    if (at < 0) return true;
    left.splice(at, 1);
    return false;
  });
};

// The internal runway is the hand-kept copy of the root runway: its deploy workflow reads the deploy settings, so the
// drift guard sits on it. The minimal runway holds only the app's own facts (the next tests).
test("the internal runway equals the root runway, comments aside, but for the named differences", () => {
  // The root's surfaces and mobile app are the full product shape; this app has neither, and no app member.
  assert.equal(internal.get("runway.yaml"), "starter/internal/root-runway.yaml", "its own copy");
  const root = runwayLines(read("runway.yaml"), ["surfaces", "mobile"]);
  const app = runwayLines(read(internal.get("runway.yaml")));
  assert.deepEqual(linesOnlyIn(root, app), [
    '  records: [github-deployments, linear-release, "slack:#deploys"]',
  ]);
  assert.deepEqual(linesOnlyIn(app, root), ["  records: [github-deployments]"]);
});

// Core 0.34.0 refuses a root runway that holds `providers.encore` (runway_engine_block_removed) and reads the root
// package.json `stackra.encore` pin for one more release only. A created app of any profile must pass both checks.
test("every profile pins the engine as stackra.engine and its runway holds no providers.encore", () => {
  for (const [name, files] of [
    ["minimal", minimal],
    ["internal", internal],
    ["full", full],
  ]) {
    const pkg = JSON.parse(read(files.get("package.json")));
    assert.match(
      pkg.stackra?.engine ?? "",
      /^\d+\.\d+\.\d+$/,
      `${name}: stackra.engine is an exact pin`,
    );
    assert.equal(pkg.stackra?.encore, undefined, `${name}: no deprecated stackra.encore pin`);
    // The active lines of the top-level `providers` block (none when the key is left out, as in minimal), and no
    // `encore:` key directly under it (two spaces in).
    const block = [];
    let inside = false;
    for (const line of runwayLines(read(files.get("runway.yaml")))) {
      if (/^\S/.test(line)) inside = line.startsWith("providers:");
      else if (inside) block.push(line);
    }
    assert.ok(
      !block.some((line) => /^ {2}encore:/.test(line)),
      `${name}: runway has no providers.encore`,
    );
  }
});

test("the internal runway's driver choices equal the root runway's in every environment", () => {
  const root = serviceConfigs(read("runway.yaml"));
  const copy = serviceConfigs(read(internal.get("runway.yaml")));
  assert.deepEqual(Object.keys(copy), ["dev", "preview", "staging", "production"]);
  assert.deepEqual(copy, root);
});

test("the minimal runway writes out every environment and the main settings, and nothing that needs an account", () => {
  assert.equal(minimal.get("runway.yaml"), "starter/minimal/root-runway.yaml", "its own copy");
  const yaml = text("runway.yaml");
  // It parses, with the keys the pinned CLI reads: the format, the name, the product key `stackra new` names members
  // after. No engine app key: 0.34.0 removed `providers.encore` and refuses a root runway that still holds it.
  const runway = readYamlSubset(yaml);
  assert.equal(runway.version, 3);
  assert.equal(runway.project, "acme-platform");
  assert.equal(runway.product?.key, "acme");
  assert.equal(runway.providers?.encore, undefined);
  // The dev values the app's pages and launch files state: the gateway and dashboard ports, 100 ports per worktree.
  assert.deepEqual(runway.environments?.dev?.infra?.gateway, { port: 4000, dashboard: 9400 });
  assert.equal(runway.environments?.dev?.lanes?.portStep, 100);
  // All four environments are in the file (owner, 2026-12-04). dev and preview are active; staging and production are
  // commented blocks, since the pinned CLI's validate refuses either without a `region`, and a region places the app
  // in a cloud account.
  assert.deepEqual(Object.keys(runway.environments), ["dev", "preview"]);
  for (const environment of ["staging", "production"])
    assert.match(
      yaml,
      new RegExp(`^ {2}# {3}${environment}:$`, "m"),
      `${environment} is a commented block`,
    );
  // The main settings with their defaults, each key marked must have or recommended.
  assert.equal(runway.edge?.tls?.minVersion, "1.2");
  assert.equal(runway.observability?.logs?.hotDays, 30);
  assert.equal(runway.release?.promote?.unit, "sha");
  assert.match(yaml, /^# Must have\./m);
  assert.match(yaml, /^# Recommended\./m);
  // Nothing active needs an account, a region, a tool or a secret: no provider is active (the engine key is gone since
  // 0.34.0), and no active line names a destination, target block, region, build order or secret list.
  assert.deepEqual(Object.keys(runway.providers ?? {}), []);
  const active = runwayLines(yaml).join("\n");
  for (const refused of [
    /^\s*destinations:/m,
    /^targets:/m,
    /^\s*region:/m,
    /^secrets:/m,
    /\bbuildOrder\b/,
  ])
    assert.doesNotMatch(active, refused);
  // And no line at all names the engine's cloud, a deploy-only secret, an account id or a Figentra region.
  for (const refused of [/encore-cloud/, /ENCORE_AUTH_KEY/, /\b\d{12}\b/, /\b(me|eu)-central-\d\b/])
    assert.doesNotMatch(yaml, refused);
  const lines = yaml.split("\n").length - 1;
  assert.ok(lines >= 120 && lines <= 220, `complete but not bloated: ${lines} lines`);
  assert.match(yaml, /^# Purpose: .*\n(?:#.*\n)*# Governing contract: /m, "the four-field header");
  // Nothing in the app would read deploy settings: the Quality Gate is its only workflow.
  assert.deepEqual(
    [...minimal.keys()].filter((path) => path.startsWith(".github/workflows/")),
    [".github/workflows/ci.yml"],
  );
});

test("a minimal app pins no Pulumi, and its runway names nothing that makes the doctor ask for it", () => {
  // At the pinned CLI the doctor (and the quick one `stackra dev` runs) needs the pulumi CLI only when the root runway
  // names `providers.aws`, and fails on any mise pin that is not installed: so the pin goes while the runway has none.
  assert.equal(minimal.get("mise.toml"), "starter/minimal/mise.toml");
  assert.doesNotMatch(text("mise.toml"), /pulumi\/pulumi/);
  assert.equal(readYamlSubset(text("runway.yaml")).providers?.aws, undefined);
  // The opt-in profiles keep the root's pins: their runways name AWS.
  for (const files of [internal, full]) assert.equal(files.get("mise.toml"), "mise.toml");
  assert.match(read("mise.toml"), /^"aqua:pulumi\/pulumi" = /m);
});

test("the minimal app keeps every ask and deny guard of the root, whatever tool it names", () => {
  const root = JSON.parse(read(".claude/settings.json")).permissions;
  const app = JSON.parse(text(".claude/settings.json")).permissions;
  // A superset, never a filter: no guard leaves a new app because its tool is Figentra's or not installed yet.
  for (const tier of ["ask", "deny"]) {
    const missing = root[tier].filter((rule) => !app[tier].includes(rule));
    assert.deepEqual(missing, [], `${tier}: every root rule is in the minimal app's ${tier} list`);
  }
  // Figentra's bot, Linear and secrets import guards are among them.
  for (const rule of ["Bash(pnpm bot:git *--tags*)", "Bash(pnpm *bot:gh *repo delete*)"])
    assert.ok(app.ask.includes(rule), `ask: ${rule}`);
  for (const rule of [
    "Bash(pnpm bot:token*)",
    "Bash(figentra bot token*)",
    "mcp__claude_ai_Linear",
    "mcp__linear__save_*",
    "Bash(figentra secrets import* --confirm*)",
  ])
    assert.ok(app.deny.includes(rule), `deny: ${rule}`);
  // The changeset guards stay although the app has no changesets yet (ON_DEMAND).
  assert.ok(app.ask.some((rule) => rule.includes("changeset")));
  assert.ok(app.deny.some((rule) => rule.includes("changeset")));
  // So do the guards on MCP servers a developer may add at user level.
  for (const rule of ["mcp__cloudflare-api__execute", "mcp__encore-cloud__db_query"])
    assert.ok(app.ask.includes(rule), `ask: ${rule}`);
  for (const rule of ["mcp__github", "mcp__plugin_engineering_github__*"])
    assert.ok(app.deny.includes(rule), `deny: ${rule}`);
  // And the guards on the secrets inbox and import script: a deny rule leaves a new app only by the owner's decision.
  const secretGuards = [
    "Read(~/Secrets-inbox/**)",
    "Edit(~/Secrets-inbox/**)",
    "Read(~/.stackra/secrets-confirm.key)",
    "Bash(pnpm secrets:import* --confirm*)",
    "Bash(pnpm secrets:import* --env prod*)",
    "Bash(pnpm secrets:import* --env=prod*)",
    "Bash(pnpm secrets:import* /ci/gate*)",
    "Bash(pnpm secrets:import* /ci/registry*)",
    "Bash(node *secrets-import.mjs* --confirm*)",
    "Bash(node *secrets-import.mjs* --env prod*)",
  ];
  for (const rule of secretGuards) assert.ok(app.deny.includes(rule), `deny: ${rule}`);
});

/**
 * The allow rules a minimal app gets, every one named, so a new root allow reaches no app without a choice here. The
 * root's allows for tools the app does not use (UNUSED_ALLOWS) and for MCP servers it does not ship are not here.
 */
const MINIMAL_ALLOWS = [
  "Bash(turbo *)",
  "Bash(docker ps*)",
  "Bash(docker logs *)",
  "Bash(docker compose *)",
  "Bash(lefthook *)",
  "Bash(gitleaks *)",
  "Bash(oxfmt *)",
  "Bash(oxlint *)",
  "Bash(jq *)",
  "Bash(mkdir *)",
  // The app's own MCP server (`stackra mcp`): the tools that run what `pnpm *` already allows, not its Encore proxy.
  "mcp__stackra__manifest",
  "mcp__stackra__validate",
  "mcp__stackra__gen",
  "mcp__stackra__new",
  "mcp__stackra__verify",
  "WebFetch(domain:code.claude.com)",
  "WebFetch(domain:docs.anthropic.com)",
  "WebFetch(domain:turborepo.com)",
  "WebFetch(domain:pnpm.io)",
  "WebFetch(domain:heroui.com)",
  "WebFetch(domain:encore.dev)",
  "WebFetch(domain:developers.cloudflare.com)",
  "WebFetch(domain:vitest.dev)",
  "WebFetch(domain:github.com)",
  "WebFetch(domain:raw.githubusercontent.com)",
  // The docs of the app's stack (permissions audit, 2026-12-04): Vite, React and Tailwind for a web app, Zod,
  // Postgres and Testcontainers for the service, oxc, mise, TypeScript and Node for the toolchain, and the web
  // platform.
  "WebFetch(domain:vite.dev)",
  "WebFetch(domain:react.dev)",
  "WebFetch(domain:tailwindcss.com)",
  "WebFetch(domain:zod.dev)",
  "WebFetch(domain:oxc.rs)",
  "WebFetch(domain:mise.jdx.dev)",
  "WebFetch(domain:www.typescriptlang.org)",
  "WebFetch(domain:nodejs.org)",
  "WebFetch(domain:developer.mozilla.org)",
  "WebFetch(domain:www.postgresql.org)",
  "WebFetch(domain:node.testcontainers.org)",
  DOCS_ALLOW,
  "Bash(pnpm *)",
  "Bash(mise *)",
  "Bash(git *)",
  "Bash(cd *)",
];

test("the minimal app allows exactly the named rules, none for a tool it does not use", () => {
  const root = JSON.parse(read(".claude/settings.json")).permissions;
  const app = JSON.parse(text(".claude/settings.json")).permissions;
  assert.deepEqual(app.allow, MINIMAL_ALLOWS);
  // Each is a root allow, so the app never allows more than the template does.
  for (const rule of MINIMAL_ALLOWS)
    assert.ok(root.allow.includes(rule), `${rule} is a root allow`);
  for (const rule of UNUSED_ALLOWS) assert.ok(!app.allow.includes(rule), `${rule} is not allowed`);
  // No allow naming Figentra reaches the app but the docs host, kept by exact match.
  assert.deepEqual(
    app.allow.filter((rule) => /figentra/i.test(rule)),
    [DOCS_ALLOW],
  );
  // Running any script with node or npx asks first, in the template and in the app (owner's decision 5).
  for (const rule of ["Bash(node *)", "Bash(npx *)"])
    for (const [name, permissions] of [
      ["root", root],
      ["minimal", app],
    ]) {
      assert.ok(!permissions.allow.includes(rule), `${name}: ${rule} is not an allow`);
      assert.ok(permissions.ask.includes(rule), `${name}: ${rule} asks`);
    }
});

/** A file as `stackra create` writes it for the app `name`: the rename list applied in order (core's starterFiles). */
const renamed = (body, name) => {
  const values = { name, scope: `@${name}`, key: name.replaceAll(/[^a-z0-9]/g, "") };
  return manifest.rename.reduce(
    (result, { from, to }) =>
      result.replaceAll(
        from,
        to.replaceAll(/\{(\w+)\}/g, (_, token) => values[token]),
      ),
    body,
  );
};

test("a created app's spelling words hold its name and its key, so a hyphenated name passes", () => {
  for (const name of ["northwind-field-ops", "shop", "w3-shop"]) {
    const key = name.replaceAll("-", "");
    for (const [profile, files] of [
      ["minimal", minimal],
      ["internal", internal],
      ["full", full],
    ]) {
      const words = renamed(read(files.get("cspell.config.yaml")), name).split("\nwords:\n")[1];
      for (const word of new Set([name, key]))
        assert.match(
          words,
          new RegExp(`^ {2}- ${word}$`, "m"),
          `${profile} app ${name} knows ${word}`,
        );
    }
  }
});

/** The file types of a spelling glob (`**\/*.{md,ts}` gives `md,ts`). */
const globTypes = (glob) => /\*\.\{([^}]+)\}/.exec(glob)?.[1];

test("the spell script, the pre-commit hook and the pre-release gate check the same file types", () => {
  const script = globTypes(JSON.parse(read("package.json")).scripts.spell);
  assert.ok(script?.includes("mjs"), "the spell script names its file types");
  assert.equal(
    // Comment lines may sit between the job name and its glob.
    globTypes(/name: cspell\n(?: {6}#.*\n)* {6}glob: (.*)/.exec(read("lefthook.yml"))?.[1] ?? ""),
    script,
  );
  assert.equal(
    globTypes(
      /function spelling\(\)[\s\S]*?"(\*\*[^"]*)"/.exec(
        read(".github/scripts/preview-gate.mjs"),
      )?.[1] ?? "",
    ),
    script,
  );
});

test("each profile's spelling list is what the script writes (run node .github/scripts/starter-overlays.mjs)", () => {
  const lists = spelling.spellingOverlays(read, tracked, manifest);
  assert.deepEqual(
    lists.map((list) => list.profile),
    Object.keys(manifest.profiles),
  );
  for (const list of lists)
    assert.ok(
      sameOverlay(existsSync(list.source) ? read(list.source) : undefined, list),
      `${list.source} is stale`,
    );
});

/**
 * The trees whose spelling lists are held to their use: the template itself, and each profile's app as `stackra
 * create` writes it (renamed with a hyphenated name, the case cspell splits), each with the texts of its files
 * (binary files left out) and its own spelling config.
 */
const SPELLING_TREES = [
  ["the template", new Map(tracked.map((path) => [path, path]))],
  ["minimal", minimal],
  ["internal", internal],
  ["full", full],
].map(([name, files]) => {
  const texts = new Map();
  for (const [target, source] of files) {
    const body = read(source);
    if (!body.includes("\0"))
      texts.set(target, name === "the template" ? body : renamed(body, "northwind-field-ops"));
  }
  return [name, texts];
});

test("every spelling list holds only words its tree's checked files use, each group sorted, no word twice", () => {
  const { byWord, spellingChecked, spellingParts, wordsUsed } = spelling;
  const rootVocabulary = spellingParts(read("cspell.config.yaml")).groups.find(
    (group) => group.name === SPELLING_GROUPS.vocabulary,
  );
  assert.ok(rootVocabulary?.words.length > 0, "the root list has a Stackra vocabulary group");
  for (const [name, texts] of SPELLING_TREES) {
    // In an app the list's own name group holds the renamed name, so the template's text is read for its shape.
    const config = texts.get("cspell.config.yaml");
    const parts = spellingParts(config);
    const checked = spellingChecked(
      texts,
      JSON.parse(texts.get("package.json")).scripts.spell,
      parts.settings,
    );
    // No word twice; in an app the name and the key are one word when the name has no hyphen.
    const all = parts.groups
      .filter((group) => name === "the template" || !/\bname\b/.test(group.name))
      .flatMap((group) => group.words.map((word) => word.toLowerCase()));
    assert.deepEqual(
      all.filter((word, at) => all.indexOf(word) !== at),
      [],
      `${name}: no word twice`,
    );
    for (const group of parts.groups) {
      // The name group is the one `stackra create` renames, so it is held only before the rename.
      const named = /\bname\b/.test(group.name);
      if (!named || name === "the template")
        assert.deepEqual(
          group.words,
          group.words.toSorted(byWord),
          `${name}: ${group.name} sorted`,
        );
      // The Stackra vocabulary is kept whether used or not, and the name whatever the app's files say.
      if (group.name === SPELLING_GROUPS.vocabulary || named) continue;
      const unused = group.words.filter(
        (word) => !wordsUsed([word], checked.values()).includes(word),
      );
      assert.deepEqual(unused, [], `${name}: every word of ${group.name} is used`);
    }
    for (const override of parts.overrides) {
      assert.deepEqual(override.words, override.words.toSorted(byWord), `${name}: override sorted`);
      assert.equal(new Set(override.words).size, override.words.length, `${name}: override once`);
      const files = [...checked].filter(([target]) => matchesAny(target, override.filenames));
      assert.ok(files.length > 0, `${name}: ${override.filenames.join(", ")} are checked files`);
      assert.deepEqual(
        override.words.filter(
          (word) =>
            !wordsUsed(
              [word],
              files.map(([, body]) => body),
            ).includes(word),
        ),
        [],
        `${name}: every word of the override for ${override.filenames.join(", ")} is used there`,
      );
    }
    // An app keeps the root's Stackra vocabulary whole.
    if (name !== "the template")
      assert.deepEqual(
        parts.groups.find((group) => group.name === SPELLING_GROUPS.vocabulary)?.words,
        rootVocabulary.words.toSorted(byWord),
        `${name}: the Stackra vocabulary is the root's`,
      );
  }
});

/**
 * The files that may still name the removed console's folder: core's skills (copied as core ships them; a stale
 * mention there is a core change), the agent guard's test fixtures (commands the guard must refuse whatever folder
 * they name), and the overlay script and its test, which name it only to refuse it in a derived page.
 */
const CONSOLE_FOLDER_ALLOWED = [
  ".agents/skills/**",
  ".github/scripts/__tests__/agent-guard.test.mjs",
  ".github/scripts/__tests__/agent-guard-corpus.mjs",
  ".github/scripts/starter-overlays.mjs",
  ".github/scripts/__tests__/starter-overlays.test.mjs",
];

test("no file the template tracks or a profile ships names the removed console's folder", () => {
  const folder = ["apps", "console"].join("/");
  for (const [name, files] of [
    ["the template", new Map(tracked.map((path) => [path, path]))],
    ...PROFILES,
  ])
    assert.deepEqual(
      [...files]
        .filter(([target]) => !matchesAny(target, CONSOLE_FOLDER_ALLOWED))
        .filter(([, source]) => existsSync(source) && read(source).includes(folder))
        .map(([target]) => target),
      [],
      `${name}: no file names ${folder}`,
    );
});

test("no app member is left: no profile has an apps/ folder and no minimal file names the docs app", () => {
  // The docs app went first; the console followed (owner, 2026-12-04): Stackra will serve it from a published
  // shell, so the template tracks nothing under apps/ and its workspace has no apps/* glob.
  assert.deepEqual(
    tracked.filter((path) => path.startsWith("apps/")),
    [],
    "no tracked path sits under apps/",
  );
  assert.doesNotMatch(read("pnpm-workspace.yaml"), /^ {2}- "?apps\//m, "no apps/ workspace glob");
  for (const [name, files] of PROFILES) {
    assert.deepEqual(
      [...files.keys()].filter((path) => path.startsWith("apps/")),
      [],
      `${name} writes nothing under apps/`,
    );
    assert.equal(
      JSON.parse(read(files.get("package.json"))).stackra?.layout?.allow?.apps,
      undefined,
      `${name} allows no apps/ folder`,
    );
  }
  // full names its folders one by one, so a tracked path it misses is a folder the manifest forgot.
  assert.deepEqual(
    tracked.filter(
      (path) =>
        !path.startsWith("apps/") &&
        !path.startsWith("starter/") &&
        !TEMPLATE_ONLY.has(path) &&
        !matchesAny(path, TEMPLATE_TOOLING) &&
        !matchesAny(path, UNUSED_IN_APPS) &&
        !full.has(path),
    ),
    [],
    "full writes every other tracked path",
  );
  const naming = [...minimal]
    .filter(([, source]) => !readFileSync(source).includes(0) && read(source).includes("apps/docs"))
    .map(([target]) => target);
  assert.deepEqual(naming, [], "no file a minimal app gets names apps/docs");
});

/** The extension ids an extensions.json recommends, one per line. */
const recommended = (jsonc) =>
  [...jsonc.matchAll(/^ {4}"([\w.-]+)",?$/gm)].map((match) => match[1]);

test("the minimal app's VS Code files name no OpenCode config and no Expo extension, as it ships neither", () => {
  assert.ok(!minimal.has("opencode.jsonc"), "a minimal app has no opencode.jsonc");
  assert.ok(
    ![...minimal.keys()].some((path) => path.startsWith("apps/mobile/")),
    "a minimal app has no mobile app",
  );
  // The root keeps both, so the transforms have something to drop.
  assert.match(read(".vscode/settings.json"), /opencode\.jsonc/);
  assert.match(read(".vscode/extensions.json"), /"expo\.vscode-expo-tools"/);
  assert.doesNotMatch(text(".vscode/settings.json"), /opencode/);
  assert.doesNotMatch(text(".vscode/extensions.json"), /expo/i);
  // Every other recommendation stays.
  assert.deepEqual(
    recommended(text(".vscode/extensions.json")),
    recommended(read(".vscode/extensions.json")).filter((id) => id !== "expo.vscode-expo-tools"),
  );
});

/** Each profile, by name, with the files it writes. */
const PROFILES = [
  ["minimal", minimal],
  ["internal", internal],
  ["full", full],
];

/**
 * A backticked path in an agent's body that core's agent check (`checkAgentSources` in `@stackra/repo-checks`, run
 * by `stackra validate`) holds to the disk: one under a member or agent folder, or one of the named root files.
 */
const AGENT_REFERENCE =
  /^(\.agents|\.claude|\.opencode|apps|packages|services|workers|tools)\/|^(AGENTS|CLAUDE|README)\.md$|^(turbo\.jsonc|pnpm-workspace\.yaml|\.oxlintrc\.jsonc|mise\.toml|lefthook\.yml|opencode\.jsonc)$/;

/** The paths an agent file names that core's agent check reads, as it reads them. */
const agentReferences = (markdown) =>
  [...markdown.replace(/^---\n[\s\S]*?\n---\n?/, "").matchAll(/`([^`\s]+)`/g)]
    .map((match) => match[1].replace(/[:#].*$/, "").replace(/[.,;)]+$/, ""))
    .filter((ref) => AGENT_REFERENCE.test(ref) && !/[<>*{}]|NNNN|XX/.test(ref));

test("no agent a profile writes names a path that profile does not ship, so `stackra validate` passes in the app", () => {
  for (const [name, files] of PROFILES) {
    const has = (ref) => {
      const folder = ref.endsWith("/") ? ref : `${ref}/`;
      return files.has(ref) || [...files.keys()].some((path) => path.startsWith(folder));
    };
    const missing = [...files]
      .filter(([target]) => /^\.agents\/agents\/[^/]+\.md$/.test(target))
      .flatMap(([target, source]) =>
        agentReferences(read(source))
          .filter((ref) => !has(ref))
          .map((ref) => `${target}: ${ref}`),
      );
    assert.deepEqual(missing, [], `every path a ${name} app's agent names is in the app`);
  }
});

test("no profile writes what belongs to this repository alone", () => {
  for (const [name, files] of PROFILES) {
    for (const path of TEMPLATE_ONLY) assert.ok(!files.has(path), `${name} never writes ${path}`);
    assert.deepEqual(
      [...files.keys()].filter((path) => matchesAny(path, TEMPLATE_TOOLING)),
      [],
      `${name} writes none of this repository's own tooling`,
    );
  }
  // `internal` and `full` take whole folders, so each excludes exactly that tooling (then `internal` what it leaves
  // out besides), and each entry is still there.
  assert.deepEqual(
    manifest.profiles.full.exclude,
    [...TEMPLATE_TOOLING, ...UNUSED_IN_APPS],
    "full excludes it, then what no app uses",
  );
  assert.deepEqual(
    manifest.profiles.internal.exclude,
    [...TEMPLATE_TOOLING, ...INTERNAL_LEFT_OUT],
    "internal excludes it, then what it leaves out",
  );
  for (const glob of [...TEMPLATE_TOOLING, ...INTERNAL_LEFT_OUT])
    assert.ok(
      tracked.some((path) => matchesAny(path, [glob])),
      `${glob} matches a tracked file`,
    );
});

/**
 * What names this repository's own tooling or the starter that only it has. Held here, not in the script, so a
 * transform cannot weaken the check it is judged by.
 */
const TEMPLATE_MENTIONS = [
  "stackra.starter.yaml",
  "starter/minimal",
  "starter/internal",
  "starter/full",
  "starter-overlays",
  "pack-starter",
  "example-drift",
  "example drift",
  "starter-create-smoke",
  "catalog-latest",
  "stackra-catalog",
];

/**
 * The hits a profile keeps on purpose, `<profile> <path> <string>` to its reason. Each is checked to be still needed.
 */
const MENTION_EXCEPTIONS = new Map([
  [
    "full docs/template-guide.md example-drift",
    "the template guide ships whole in full (the owner's ruling); its drift lines describe the template",
  ],
  [
    "full docs/template-guide.md example drift",
    "the template guide ships whole in full (the owner's ruling); its drift lines describe the template",
  ],
  [
    "full docs/template-guide.md catalog-latest",
    "the template guide ships whole in full (the owner's ruling); its catalog line describes the template",
  ],
  // The agent guard's test ships to every profile as it is here, beside the guard, and holds this repository's
  // overlay check as a sample command the guard reads, not as a file the app runs.
  ...PROFILES.map(([name]) => [
    `${name} .github/scripts/__tests__/agent-guard.test.mjs starter-overlays`,
    "the guard's test checks that the overlay check, an everyday command here, is allowed",
  ]),
]);

test("no file a profile writes names this repository's own tooling or the starter", () => {
  const found = [];
  const hits = new Set();
  for (const [name, files] of PROFILES)
    for (const [target, source] of files) {
      const bytes = readFileSync(source);
      if (bytes.includes(0)) continue;
      const body = bytes.toString("utf8");
      for (const piece of TEMPLATE_MENTIONS)
        if (body.includes(piece)) {
          const key = `${name} ${target} ${piece}`;
          hits.add(key);
          if (!MENTION_EXCEPTIONS.has(key)) found.push(key);
        }
    }
  assert.deepEqual(found, []);
  for (const key of MENTION_EXCEPTIONS.keys()) assert.ok(hits.has(key), `${key} is still a hit`);
});

/**
 * The only lines of the minimal app that may name the service runtime (Stackra's engine, which a created app never
 * names: matched by /encore/i), as `[path, literal, reason]`. A line passes when it holds a literal listed for its
 * path; any other line that names the engine fails the test below. Two kinds are here: a literal the pinned CLI or
 * the engine needs as written (a file name, a key, a pin, an import, a generated name), and a permission rule of the
 * agent guard and the settings it sits beside, which this repository does not reword. An entry may be removed only
 * when its literal is gone from every shipped file: a later Stackra version drops each "required" one (its CLI stops
 * reading the name), and the permission rules go when core's guard and settings stop naming the CLI. Each entry is
 * checked to be still needed.
 */
const ENGINE_NAME_ALLOWED = [
  ...[
    "/services/*/encore.app",
    "**/stackra-encore/*",
    ".encore/",
    "encore.gen/",
    "encore.gen.go",
    "encore.gen.cue",
  ].map((literal) => [
    ".gitignore",
    literal,
    "required: the pinned CLI and the engine write these names",
  ]),
  ...[".oxfmtrc.jsonc", ".oxlintrc.jsonc"].map((path) => [
    path,
    "**/stackra-encore/**",
    "required: the pinned CLI names the generated service files' folder",
  ]),
  ...["**/.encore", "**/encore.gen"].map((literal) => [
    ".vscode/settings.json",
    literal,
    "required: the engine writes these folders",
  ]),
  [
    "AGENTS.md",
    "`encore.dev`",
    "required: the service dependency `stackra validate` holds to the root pin",
  ],
  ["cspell.config.yaml", "- encore", "required: the spelling word the lines allowed here use"],
  [
    "mise.toml",
    '"aqua:encoredev/encore"',
    "required: the pinned CLI needs the engine's CLI under this name",
  ],
  ...["encore.gen.go", "encore.gen.cue", "/.encore", "/encore.gen"].map((literal) => [
    "services/example/.gitignore",
    literal,
    "required: the engine writes these names in the service",
  ]),
  ["services/example/package.json", '"encore.dev"', "required: the engine's runtime dependency"],
  [
    "services/example/src/modules/compliance/__tests__/compliance-wiring.test.ts",
    "encoreCronJobs",
    "required: the name @stackra/scheduler exports",
  ],
  // The cache and secret-store packages' engine drivers, which 0.34.0 gen lists in the manifest's driver tables
  // (a driver name `"encore"` in `candidates` and as a table key) and the manifest's own `"encore"` section.
  ...[
    "encore_bucket",
    "EncoreBucket",
    '"encore"',
    "EncoreCacheDriver",
    "EncoreSecretStoreDriver",
  ].map((literal) => [
    "services/example/stackra.manifest.json",
    literal,
    "required: generated by `stackra gen` from the pinned packages",
  ]),
  [
    "services/example/tsconfig.json",
    "`stackra encore:prepare`",
    "required: the pinned CLI's command name",
  ],
  ["turbo.jsonc", "ENCORE_*", "required: the engine's own environment settings"],
  // Permission rules: the agent guard, its test and the settings rules name the engine's CLI to allow or refuse it.
  ...[
    "wrangler, encore, infisical",
    "encoreSecret",
    "`encore secret set|get`",
    "encoreDestroy",
    "`encore db reset`",
    "Application Support\\/(?:encore|sops)",
    "encore\\.gen|\\.encore",
    "`encore.gen/` and `.encore/`",
    "wrangler encore infisical",
    'case "encore"',
    '"encore deploy"',
  ].map((literal) => [".agents/hooks/guard.mjs", literal, "permission rule: the agent guard"]),
  ...[
    '"encore deploy"',
    '"encore secret set --type prod X"',
    '"encore db reset"',
    '"encore env delete staging"',
    '"encore secret $X K"',
    '"encore secret --type prod set X"',
    '"encore run"',
  ].map((literal) => [
    ".github/scripts/__tests__/agent-guard.test.mjs",
    literal,
    "permission rule: the agent guard's test",
  ]),
  ...[
    "domain:encore.dev",
    // No `Bash(encore *)` here: the minimal app drops that allow (UNUSED_ALLOWS, permissions audit 2026-12-04).
    "Bash(encore env delete*)",
    "Bash(encore db reset*)",
    "mcp__encore-cloud__",
    "Application Support/encore/",
    "Bash(encore secret set*)",
    "Bash(encore deploy*)",
  ].map((literal) => [
    ".claude/settings.json",
    literal,
    "permission rule: the settings beside the guard",
  ]),
];

test("no line of the minimal app names the engine but the allowed literals", () => {
  const found = [];
  const used = new Set();
  for (const [target, source] of minimal) {
    const bytes = readFileSync(source);
    if (bytes.includes(0)) continue;
    const allowed = ENGINE_NAME_ALLOWED.filter(([path]) => path === target);
    for (const [index, line] of bytes.toString("utf8").split("\n").entries()) {
      if (!/encore/i.test(line)) continue;
      const hits = allowed.filter(([, literal]) => line.includes(literal));
      for (const allow of hits) used.add(allow);
      if (hits.length === 0) found.push(`${target}:${index + 1}: ${line.trim()}`);
    }
  }
  assert.deepEqual(
    found,
    [],
    "these lines name the engine; reword them or allow the literal with its reason",
  );
  for (const allow of ENGINE_NAME_ALLOWED)
    assert.ok(used.has(allow), `${allow[0]} ${allow[1]} is still needed`);
});

test("no Markdown table a profile writes holds a name `stackra create` renames", () => {
  // A rename changes a cell's width but not its padding, so the app's format check would fail on the table.
  const names = manifest.rename.map((rule) => rule.from);
  const found = [];
  for (const [name, files] of PROFILES)
    for (const [target, source] of files) {
      if (!/\.mdx?$/.test(target)) continue;
      for (const [index, line] of read(source).split("\n").entries())
        if (line.startsWith("|") && names.some((from) => line.includes(from)))
          found.push(`${name} ${target}:${index + 1}`);
    }
  assert.deepEqual(found, []);
});

/**
 * The tools a root package.json script may start, each with what provides it: a devDependency of the root, or a
 * tool mise.toml pins (`mise:<name>`).
 */
const SCRIPT_BINARIES = {
  stackra: "@stackra/cli",
  turbo: "turbo",
  oxfmt: "oxfmt",
  oxlint: "oxlint",
  cspell: "cspell",
  changeset: "@changesets/cli",
  "cyclonedx-npm": "@cyclonedx/cyclonedx-npm",
  gitleaks: "mise:gitleaks",
  lefthook: "lefthook",
  node: "mise:node",
};

/** The shell words a script may put around its tools (`prepare`'s `if [ -e .git ]; then …; fi`): they start none. */
const SHELL_WORDS = new Set(["if", "fi", "echo"]);

test("every root package.json script of each profile starts a tool it has, on files it ships", () => {
  for (const [name, files] of PROFILES) {
    const pkg = JSON.parse(read(files.get("package.json")));
    const mise = read(files.get("mise.toml"));
    for (const [script, command] of Object.entries(pkg.scripts))
      for (const step of command.split(/&&|\|\||;/)) {
        const [binary, ...args] = step
          .trim()
          .replace(/^(?:then|else)\s+/, "")
          .split(/\s+/);
        if (SHELL_WORDS.has(binary)) continue;
        const provider = SCRIPT_BINARIES[binary];
        assert.ok(provider !== undefined, `${name} ${script}: ${binary} is a known tool`);
        if (provider.startsWith("mise:"))
          assert.match(mise, new RegExp(`^${provider.slice(5)} = `, "m"), `${name} ${script}`);
        else
          assert.ok(
            provider in (pkg.devDependencies ?? {}),
            `${name} ${script}: ${provider} is a devDependency`,
          );
        // A repository file a script names is one the profile writes.
        for (const arg of args.filter((word) => /^\.?[\w-]+\/.*\.\w+$/.test(word)))
          assert.ok(files.has(arg), `${name} ${script} runs ${arg}, which the profile writes`);
      }
  }
});

/**
 * The scripts whose name pnpm 12 (12.16.1, `pnpm help --all`) keeps for its own command, so `pnpm <name>` never
 * runs the script: `doctor` is run as `pnpm run doctor`, and `sbom` as `npm run sbom`, because the release workflow
 * runs it through npm (cyclonedx-npm refuses pnpm as its runner). `clean` and `test` are built-ins too, but a script
 * of that name overrides them, so `pnpm clean` and `pnpm test` run the scripts.
 */
const PNPM_OWN = { doctor: "pnpm run", sbom: "npm run" };

/**
 * The rows of a README's command tables (each table whose header is `| Command | What it does |`), by the script
 * each row runs: the word after `pnpm run`, `npm run` or `pnpm` in the row's first backticked command, or the bare
 * name of a lifecycle script (`prepare`, which `pnpm install` runs).
 * @param markdown - the README.
 * @returns each row's script name and how its command starts.
 */
function commandRows(markdown) {
  const rows = [];
  let inTable = false;
  for (const line of markdown.split("\n")) {
    if (/^\|\s*Command\s*\|\s*What it does\s*\|$/.test(line)) inTable = true;
    else if (!line.startsWith("|")) inTable = false;
    else if (inTable && !/^\|\s*-+\s*\|/.test(line)) {
      const command = /^\|\s*`([^`]+)`/.exec(line)?.[1] ?? "";
      const [, runner = "", script = command] =
        /^(pnpm run|npm run|pnpm) (\S+)/.exec(command) ?? [];
      rows.push({ script, runner, line });
    }
  }
  return rows;
}

test("every root script has one row in its README's command tables, and every row runs a script", () => {
  for (const [name, files] of [
    [
      "template",
      new Map([
        ["package.json", "package.json"],
        ["README.md", "README.md"],
      ]),
    ],
    ...PROFILES,
  ]) {
    const scripts = Object.keys(JSON.parse(read(files.get("package.json"))).scripts);
    const rows = commandRows(read(files.get("README.md")));
    const named = rows.map((row) => row.script);
    assert.deepEqual(
      [...named].sort(),
      [...new Set(named)].sort(),
      `${name}: no script has two rows`,
    );
    assert.deepEqual(
      scripts.filter((script) => !named.includes(script)),
      [],
      `${name}: every package.json script has a row`,
    );
    assert.deepEqual(
      rows.filter((row) => !scripts.includes(row.script)).map((row) => row.line),
      [],
      `${name}: every row names a script package.json has`,
    );
    for (const row of rows) {
      // A lifecycle script is named bare; every other row starts with the runner that really runs the script.
      if (row.runner === "") assert.equal(row.script, "prepare", `${name}: ${row.line}`);
      else assert.equal(row.runner, PNPM_OWN[row.script] ?? "pnpm", `${name}: ${row.line}`);
    }
  }
});

/**
 * A value a created app's root package.json must not keep: a marker left to fill in, an angle-bracket slot, a
 * sample domain or a "your-" stand-in. The `name` is not checked here: `acme-platform` is the token `stackra create`
 * renames to the app's name, held below.
 */
const PLACEHOLDER =
  /\b(?:TODO|TBD|FIXME|XXX|CHANGEME|lorem)\b|<[^>]*>|example\.(?:com|org)|\byour[-_ ]/i;

/**
 * Each leaf of a JSON value with its dotted path; an empty object or array is a leaf of its own.
 * @param value - the JSON value.
 * @param path - the path so far.
 * @returns the `[path, value]` pairs.
 */
const leaves = (value, path = "") =>
  value !== null && typeof value === "object" && Object.keys(value).length > 0
    ? Object.entries(value).flatMap(([key, child]) => leaves(child, path ? `${path}.${key}` : key))
    : [[path, value]];

test("no root package.json field of the template or a profile is empty or a placeholder", () => {
  for (const [name, path] of [
    ["template", "package.json"],
    ...PROFILES.map(([profile, files]) => [profile, files.get("package.json")]),
  ]) {
    const pkg = JSON.parse(read(path));
    assert.equal(pkg.name, "acme-platform", `${name}: the name is the token create renames`);
    for (const [key, value] of leaves(pkg)) {
      if (key === "name") continue;
      assert.ok(
        typeof value === "boolean" ||
          typeof value === "number" ||
          (typeof value === "string" && value.trim() !== ""),
        `${name} ${key}: has a value`,
      );
      if (typeof value === "string")
        assert.doesNotMatch(value, PLACEHOLDER, `${name} ${key}: is not a placeholder`);
    }
  }
});

/** The surfaces of a root runway (`surfaces:` entries), which gen renders as `surface-<name>` dev servers. */
const surfaces = (yaml) =>
  [...(/^surfaces:\n((?:(?: .*)?\n)*)/m.exec(yaml)?.[1] ?? "").matchAll(/^ {2}([\w-]+):/gm)].map(
    (match) => match[1],
  );

test("each profile's launch files name only the dev servers it has: its app members and its surfaces", () => {
  assert.deepEqual(surfaces(read("runway.yaml")), ["console", "landing"]);
  for (const [name, files] of PROFILES) {
    const members = [...files.keys()]
      .map((path) => /^apps\/([^/]+)\/package\.json$/.exec(path)?.[1])
      .filter((member) => member !== undefined);
    const devServers = new Set([
      ...members,
      ...surfaces(read(files.get("runway.yaml"))).map((surface) => `surface-${surface}`),
    ]);
    const names = launchNames(read(files.get(".claude/launch.json")));
    // Exactly its dev servers: the console surface for a minimal app (STA-3663), none for an internal one (no
    // surface, no app member), the two surfaces for a full one.
    assert.deepEqual(
      names.toSorted(),
      [...devServers].toSorted(),
      `${name} launches its dev servers`,
    );
    assert.deepEqual(
      devTasks(read(files.get(".vscode/tasks.json"))),
      names.map((server) => `dev: ${server}`),
      `${name}: one dev task per launch configuration`,
    );
    // Every filter names a package the profile writes.
    const packages = new Set(
      [...files]
        .filter(([target]) => /(^|\/)package\.json$/.test(target))
        .map(([, source]) => JSON.parse(read(source)).name),
    );
    for (const path of [".claude/launch.json", ".vscode/tasks.json"])
      for (const [, filter] of read(files.get(path)).matchAll(/--filter[= ](@?[\w./-]+)/g))
        assert.ok(packages.has(filter.replace(/\^?\.\.\.$/, "")), `${name} ${path}: ${filter}`);
  }
  assert.deepEqual(launchNames(read(full.get(".claude/launch.json"))), [
    "surface-console",
    "surface-landing",
  ]);
});

test("the internal profile keeps Figentra's setup for an app Figentra runs", () => {
  for (const path of [
    ".github/CODEOWNERS",
    ".github/workflows/deploy.yml",
    ".agents/agents/git-steward.md",
    ".agents/rules/linear.md",
  ])
    assert.equal(internal.get(path), path, `internal writes ${path}`);
  for (const path of [".npmrc", ".mcp.yaml", ".claude/settings.json", "pnpm-workspace.yaml"])
    assert.equal(internal.get(path), path, `internal keeps the root ${path}`);
  // The policies, the GitHub templates and the ruleset stay (owner's ruling, STA-2877).
  for (const path of [
    "SECURITY.md",
    ".github/rulesets/main.json",
    ".github/ISSUE_TEMPLATE/config.yml",
    "stackra.lock.yaml",
  ])
    assert.equal(internal.get(path), path, `internal keeps the root ${path}`);
  // Its own front pages and package.json: the app's, not the template's.
  for (const path of [
    "package.json",
    "README.md",
    "AGENTS.md",
    "CONTRIBUTING.md",
    ".gitattributes",
    ".github/pull_request_template.md",
    ".github/workflows/ci.yml",
  ])
    assert.equal(internal.get(path), `starter/internal/${path}`, `internal: ${path}`);
  // The workflow's commands are the `--product` build and deploy, which publish only surfaces and mobile apps; the
  // internal runway has neither, so its front page must not say the workflow deploys the app.
  const runway = read(internal.get("runway.yaml"));
  assert.doesNotMatch(runway, /^(surfaces|mobile):/m);
  assert.match(read(".github/workflows/deploy.yml"), /stackra build --product /);
  const front = read(internal.get("README.md"));
  assert.match(front, /deploy\.yml`\s+does not deploy this app yet/);
  assert.doesNotMatch(front, /deploy\.yml`\s+deploys/);
  const pkg = JSON.parse(read(internal.get("package.json")));
  assert.equal(pkg.scripts.validate, "stackra validate");
  // No layout allowance: the app has no `apps/` folder (no profile has one), nor the template's starter files.
  assert.equal(pkg.stackra?.layout, undefined);
  // The same app otherwise: the service.
  for (const path of tracked.filter((file) => file.startsWith("services/")))
    assert.ok(minimal.has(path) && internal.has(path), `${path} in both`);
});

test("the internal and full front pages describe the app they ship, not the template", () => {
  // The example service carries the `notes` module, so it is no longer exactly what `stackra new` writes.
  for (const [name, files] of [
    ["internal", internal],
    ["full", full],
  ]) {
    const agents = read(files.get("AGENTS.md"));
    assert.doesNotMatch(agents, /exactly\s+what/, `${name} AGENTS.md`);
    assert.match(agents, /started\s+as\s+what\s+`stackra\s+new`\s+writes/, `${name} AGENTS.md`);
  }
  // An internal app has no package, surface, mobile app or mobile, store or landing assets.
  const agents = read(internal.get("AGENTS.md"));
  for (const piece of ["`mobile/<app>/`", "`store/<app>/<locale>/`", "loaded by a surface"])
    assert.ok(!agents.includes(piece), `internal AGENTS.md names ${piece}`);
  assert.deepEqual(
    [...internal.keys()].filter((path) =>
      /^(packages|assets\/(mobile|store|landing))\//.test(path),
    ),
    [],
  );
  // A full app is made from the lean starter; it is not the starter.
  const readme = read(full.get("README.md"));
  assert.doesNotMatch(readme, /the \*\*lean starter\*\*|: the lean starter;|D16/);
  // Linear `STA-` keys are Figentra's process: the template's own page keeps the rule, a full app's page drops it.
  assert.match(read("README.md"), /carries a Linear `STA-` key/);
  assert.doesNotMatch(readme, /STA-/, "full README.md names no Linear key");
  // Every created app's front page is the app's own: it points at nothing of the template's repository (its
  // releases, security policy or CI) and credits no author, so a full app's security link is the SECURITY.md it ships.
  for (const [name, files] of PROFILES) {
    const page = read(files.get("README.md"));
    assert.doesNotMatch(page, /stackra-template|is made by/, `${name} README.md`);
  }
  assert.match(readme, /\[security policy\]\(SECURITY\.md\)/);
  assert.equal(full.get("SECURITY.md"), "SECURITY.md", "full ships the policy its README links");
});

/** The markers around a created app's Built with Stackra block (`builtWithStackra` in the overlay script). */
const STRIP_START = "<!-- Built with Stackra: start";
const STRIP_END = "<!-- Built with Stackra: end -->";

/** A page's Built with Stackra block, from its start marker to its end marker. */
const strip = (page) => page.slice(page.indexOf(STRIP_START), page.indexOf(STRIP_END));

test("every relative image, source and link of each created app's README is a file that app has", () => {
  // Backticked paths and Markdown links are `namedPaths`' job (minimal); an HTML `src`, `srcset` or `href` to a
  // missing file would ship a broken image and fail nothing else, so each is held to the profile's own files.
  for (const [name, files] of PROFILES) {
    const missing = htmlTargets(read(files.get("README.md"))).filter((path) => !files.has(path));
    assert.deepEqual(missing, [], `${name} README.md`);
  }
});

test("a created app's README opens with its own title, then a Built with Stackra block with the banner", () => {
  for (const [name, files] of PROFILES) {
    const page = read(files.get("README.md"));
    const [title, start, end] = ["# acme-platform\n", STRIP_START, STRIP_END].map((piece) =>
      page.indexOf(piece),
    );
    const firstSection = page.search(/^## /m);
    assert.ok(title >= 0 && title < start, `${name}: the app's title comes first`);
    assert.ok(
      start < end && end < firstSection,
      `${name}: the block sits before the first section`,
    );
    const block = page.slice(start, end);
    // The Stackra banner in the template front page's light and dark markup (owner, 2026-12-04), below the app's own
    // title: no second heading, no social preview and no horizontal mark.
    const picture =
      /<picture>\s*<source media="\(prefers-color-scheme: dark\)" srcset="([^"]+)" \/>\s*<img src="([^"]+)"/;
    assert.deepEqual(
      picture.exec(block)?.slice(1),
      picture.exec(read("README.md"))?.slice(1),
      name,
    );
    assert.match(
      block,
      /alt="Stackra\. One backend, every surface\." width="100%"/,
      `${name}: the banner`,
    );
    assert.doesNotMatch(block, /stackra-horizontal|social-preview|<h1/);
    assert.match(block, /may be shown only unmodified/, `${name}: the notice sentence`);
    assert.match(block, /One backend, every surface\./, `${name}: the tagline`);
    assert.match(block, /Delete it, or put your own brand here/, `${name}: the owner may drop it`);
  }
  // `full` shows the same block as `minimal`, with the licence it has.
  const fullBlock = strip(read(full.get("README.md"))).replace(/^ *<a href="LICENSE">.*\n/m, "");
  assert.equal(fullBlock.replaceAll(/\s+/g, " "), strip(text("README.md")).replaceAll(/\s+/g, " "));
});

test("a profile that shows the Stackra banner ships it and its notice, and no unused mark", () => {
  for (const path of BRAND_MARKS) assert.ok(tracked.includes(path), `${path} is in the template`);
  for (const [name, files] of PROFILES) {
    const shows = read(files.get("README.md")).includes(STRIP_START);
    for (const path of BRAND_MARKS)
      assert.equal(
        files.has(path),
        shows,
        `${name} writes ${path} exactly when its README shows the banner`,
      );
    // What no app uses is written by no profile, and the horizontal mark the block showed before is named by none.
    for (const path of UNUSED_IN_APPS) {
      assert.ok(tracked.includes(path), `${path} is still in the template`);
      assert.ok(!files.has(path), `${name} never writes ${path}`);
      if (path.startsWith(".github/assets/"))
        for (const [target, source] of files)
          if (!/\.(png|svg)$/.test(target))
            assert.ok(
              !read(source).includes(path.split("/").pop()),
              `${name}: ${target} names ${path}`,
            );
    }
  }
  // The template's own social preview and lockups stay Figentra's furniture.
  for (const glob of TEMPLATE_BRAND_IMAGES) {
    const matched = tracked.filter((path) => matchesAny(path, [glob]));
    assert.ok(matched.length > 0, `${glob} matches a tracked file`);
    for (const path of matched) assert.ok(!minimal.has(path), `minimal never writes ${path}`);
  }
  // The notice's wording is what allows the block: shown unmodified, to say a project is built with Stackra.
  assert.match(
    read(".github/assets/NOTICE"),
    /may be shown unmodified to say that a project is built with Stackra/,
  );
  // Neither app without a licence gets the MIT licence or the root NOTICE with the marks.
  for (const path of ["LICENSE", "NOTICE"])
    assert.ok(!minimal.has(path), `minimal never writes ${path}`);
});

test("the internal profile has no licence, template brand images, changesets or package release", () => {
  for (const path of [
    "LICENSE",
    "NOTICE",
    ".github/assets/social-preview.png",
    ".github/assets/brand/stackra-horizontal.light.en.svg",
    ".changeset/config.json",
    ".github/workflows/release.yml",
    ".github/scripts/publish-service-contracts.sh",
    "docs/template-guide.md",
  ]) {
    assert.ok(tracked.includes(path), `${path} is still in the template`);
    assert.ok(!internal.has(path), `internal never writes ${path}`);
  }
  assert.deepEqual(
    [...internal.keys()].filter((path) => path.startsWith(".changeset/")),
    [],
  );
  // Of `docs/`, exactly the two project guides its AGENTS.md and CONTRIBUTING.md link to (STA-3476), each as the
  // template has it; the template guide stays out (asserted above).
  assert.deepEqual(
    [...internal.keys()].filter((path) => path.startsWith("docs/")).toSorted(),
    INTERNAL_GUIDES.toSorted(),
  );
  for (const path of INTERNAL_GUIDES)
    assert.equal(internal.get(path), path, `${path} ships as it is`);
  const internalAgents = read(internal.get("AGENTS.md"));
  const internalContributing = read(internal.get("CONTRIBUTING.md"));
  for (const path of INTERNAL_GUIDES)
    assert.ok(internalAgents.includes(`(${path})`), `the internal AGENTS.md links ${path}`);
  assert.ok(
    internalContributing.includes("(docs/programming-model.md)"),
    "the internal CONTRIBUTING.md links the programming model guide",
  );
  // A guide an internal app ships names no file the app does not get.
  for (const path of INTERNAL_GUIDES)
    assert.doesNotMatch(read(path), /template-guide/, `${path} names no template-only guide`);
  // The owner amended STA-2877 on 2026-12-04: of `.github/assets/`, an internal app ships exactly the unmodified
  // Stackra banner and its notice (BRAND_MARKS), which its README's Built with Stackra block shows; never the MIT
  // LICENSE or the root NOTICE.
  assert.deepEqual(
    [...internal.keys()].filter((path) => path.startsWith(".github/assets/")).toSorted(),
    BRAND_MARKS.toSorted(),
  );
  const pkg = JSON.parse(read(internal.get("package.json")));
  assert.equal(pkg.license, "UNLICENSED");
  assert.deepEqual(
    Object.keys(pkg.scripts).filter((name) => name.startsWith("changeset")),
    [],
    "no changeset script",
  );
  assert.deepEqual(
    Object.keys(pkg.devDependencies).filter((name) => name.startsWith("@changesets/")),
    [],
    "no changesets dependency",
  );
  // The pages it writes name none of what it left out. The agent setup (`.agents/`), the guard lists that refuse
  // release commands (.claude/settings.json, opencode.jsonc), the code owners, the spelling words and the members'
  // changelogs keep the root's text on purpose. The marks' own notice, `.github/assets/NOTICE`, ships and may be
  // named; the root NOTICE may not.
  const pages = [
    "README.md",
    "AGENTS.md",
    "CONTRIBUTING.md",
    ".gitattributes",
    ".github/pull_request_template.md",
    ".github/workflows/README.md",
  ];
  for (const path of pages)
    for (const piece of [
      "changeset",
      "Changesets",
      "NOTICE",
      "MIT licence",
      "MIT license",
      "release.yml",
    ])
      assert.ok(
        !read(internal.get(path)).replaceAll(".github/assets/NOTICE", "").includes(piece),
        `internal ${path} names ${piece}`,
      );
});

/** The job ids of a workflow, in order. */
const jobs = (yaml) =>
  [...yaml.split(/^jobs:\n/m)[1].matchAll(/^ {2}([\w-]+):$/gm)].map((match) => match[1]);

test("the full profile's release workflow has every job but the one that publishes this template", () => {
  assert.deepEqual(jobs(read(".github/workflows/release.yml")), [
    "preflight",
    "release",
    "starter",
    "contracts",
    "sbom",
  ]);
  const release = read(full.get(".github/workflows/release.yml"));
  assert.deepEqual(jobs(release), ["preflight", "release", "contracts", "sbom"]);
  assert.doesNotMatch(release, /starter|pack-starter/);
  const pkg = JSON.parse(read(full.get("package.json")));
  assert.equal(pkg.scripts.validate, "stackra validate");
  assert.equal(pkg.stackra.layout, undefined, "a full app has no apps/ or starter/ to allow");
});

test("a profile transform whose anchor is gone fails instead of shipping the root text", () => {
  assert.throws(
    () => edit("x.md", "a b", [["c", "d"]]),
    /x\.md: the file changed shape and has no "c"; teach/,
  );
  // A multi-line anchor prints whole, on one line; a pattern prints as its source.
  assert.throws(
    () =>
      edit("x.md", "a", [
        ["one\ntwo three four five six seven eight nine ten eleven twelve thirteen end", "d"],
      ]),
    (error) =>
      error.message.includes('"one\\ntwo three') &&
      error.message.includes('thirteen end"') &&
      !error.message.includes("\n"),
  );
  assert.throws(() => edit("x.md", "a", [[/^c\n/m, "d"]]), /has no \/\^c\\n\/m;/);
  // A refused leftover names the file the copy came from.
  assert.throws(
    () =>
      transforms.packageJson(
        read("package.json").replace('"description"', '"changeset-x": "", "description"'),
      ),
    /package\.json: the file changed shape and its derived copy still holds changeset/,
  );
  assert.equal(edit("x.md", "a\nb c", [["a b", "z"]]), "z c");
  assert.throws(() => transforms.productRelease("name: Release\n"), /release\.yml.*no/);
  assert.throws(() => transforms.fullReadme("# x\n"), /README\.md.*no/);
  assert.throws(() => transforms.fullAgents("# x\n"), /AGENTS\.md.*no/);
  assert.throws(() => transforms.internalAgents("# x\n"), /AGENTS\.md.*no/);
  // The internal README derives from the minimal one, and its error names that file.
  assert.throws(
    () => transforms.internalReadme("# x\n"),
    /^Error: starter\/minimal\/README\.md: the file changed shape and has no /,
  );
  assert.throws(() => transforms.workflowsReadme("# x\n", "full"), /workflows\/README\.md.*no/);
  assert.throws(() => transforms.internalContributing("# x\n"), /CONTRIBUTING\.md.*no/);
  assert.throws(() => transforms.internalPullRequestTemplate("# x\n"), /pull_request.*no/);
  assert.throws(() => transforms.gitattributes("* text\n"), /\.gitattributes.*no/);
  assert.throws(() => transforms.productCiWorkflow("name: CI\n"), /ci\.yml.*no/);
});

/**
 * What each derived overlay's transform gets when its root file has none of the text it edits: an empty JSON object
 * for a JSON file (and the tasks file, whose body is JSON) or a one-line document for the rest.
 */
const reshaped = ({ path, json }) =>
  json || path === ".vscode/tasks.json" ? "{}" : "# reshaped\n";

test("every transform throws when its root file lacks an anchor it edits", async (t) => {
  for (const overlay of DERIVED) {
    const { profile = "minimal", path, from = path, derive, withReader = false } = overlay;
    // A `withReader` transform reads other files too (deriveOverlays passes the reader the same way).
    const run = (source) => (withReader ? derive(source, read) : derive(source));
    await t.test(`${profile} ${path}`, () => {
      assert.doesNotThrow(() => run(read(from)), "the root file as it is derives");
      assert.throws(
        () => run(reshaped(overlay)),
        /changed shape and has no|: no /,
        "a root file without the anchors fails",
      );
    });
  }
});

test("a transform drops what it names and refuses a Figentra token it cannot place", () => {
  const pkg = JSON.parse(
    transforms.packageJson(
      JSON.stringify({
        description: "the template",
        license: "MIT",
        scripts: {
          validate: "stackra validate && node .github/scripts/example-drift.mjs",
          changeset: "changeset",
          "changeset:status": "changeset status",
          verify: "stackra verify",
          sbom: "cyclonedx-npm --output-file sbom.cdx.json",
        },
        devDependencies: {
          "@changesets/changelog-git": "catalog:release",
          "@changesets/cli": "catalog:release",
          "@cyclonedx/cyclonedx-npm": "catalog:release",
          oxfmt: "catalog:quality",
        },
        stackra: {
          encore: "1.58.10",
          layout: { allow: { starter: "b", "stackra.starter.yaml": "c" } },
        },
      }),
    ),
  );
  assert.deepEqual(pkg, {
    description: "A Stackra app: one pnpm and Turborepo workspace with one service.",
    license: "UNLICENSED",
    scripts: { validate: "stackra validate", verify: "stackra verify" },
    // The console surface's line joins the dev dependencies, in code-point order (STA-3663).
    devDependencies: { "@stackra/stackra-console": "catalog:stackra", oxfmt: "catalog:quality" },
    // No layout allowance left: the template's two go, and the app has no `apps/` folder to allow.
    stackra: { encore: "1.58.10" },
  });
  // A reshaped root file whose leftover the transform does not know fails loudly.
  const rootPackage = JSON.parse(read("package.json"));
  const withPackage = (change) => JSON.stringify(change(structuredClone(rootPackage)));
  assert.throws(
    () =>
      transforms.packageJson(
        withPackage((value) => {
          value.scripts.check = "node .github/scripts/example-drift.mjs --all";
          return value;
        }),
      ),
    /package\.json.*example-drift/,
  );
  assert.throws(
    () =>
      transforms.packageJson(
        withPackage((value) => {
          value.scripts.release = "changeset publish";
          return value;
        }),
      ),
    /package\.json.*changeset/,
  );
  // A minimal app has no release workflow, so nothing runs an SBOM script left in it.
  assert.throws(
    () =>
      transforms.packageJson(
        withPackage((value) => {
          value.scripts["sbom:check"] = "cyclonedx-npm --validate";
          return value;
        }),
      ),
    /package\.json.*(sbom|cyclonedx)/,
  );
  assert.throws(
    () =>
      transforms.packageJson(
        withPackage((value) => {
          value.devDependencies["@figentra-oss/flow"] = "catalog:";
          return value;
        }),
      ),
    /package\.json.*@figentra-oss/,
  );
  assert.throws(
    () =>
      transforms.lefthook(
        `${read("lefthook.yml")}\npre-push:\n  jobs:\n    - run: npx fflow gate\n`,
      ),
    /lefthook\.yml.*fflow/,
  );
  assert.throws(
    () =>
      transforms.pnpmWorkspace(`${read("pnpm-workspace.yaml")}\n  "@figentra-oss/cli": 1.0.0\n`),
    /@figentra-oss/,
  );
  assert.throws(
    () => transforms.mcpYaml("mcpServers:\n  heroui-react:\n    command: npx\n"),
    /no stackra server/,
  );
  const guards = {
    ask: ["Bash(pnpm *bot:gh *repo delete*)", "mcp__encore-cloud__db_query"],
    deny: [
      "Bash(figentra bot *)",
      "Read(~/Secrets-inbox/**)",
      "mcp__linear__save_*",
      "mcp__claude_ai_Linear",
      "mcp__github",
    ],
  };
  const rootSettings = {
    env: {
      GIT_EDITOR: "true",
      GIT_AUTHOR_NAME: "bot",
      GIT_AUTHOR_EMAIL: "bot@example.com",
      GIT_COMMITTER_NAME: "bot",
      GIT_COMMITTER_EMAIL: "bot@example.com",
    },
    permissions: {
      allow: [
        "mcp__linear__get_*",
        "WebFetch(domain:linear.app)",
        "mcp__stackra",
        "Bash(jq *)",
        ...UNUSED_ALLOWS,
      ],
      ...guards,
    },
    hooks: { PreToolUse: [] },
    enableAllProjectMcpServers: true,
  };
  // Only allows leave: every ask and deny guard stays, Figentra's bot and Linear ones included. The approval of every
  // project MCP server becomes the approval of the app's own servers by name.
  assert.deepEqual(JSON.parse(transforms.claudeSettings(JSON.stringify(rootSettings))), {
    env: { GIT_EDITOR: "true" },
    permissions: { allow: ["mcp__stackra", "Bash(jq *)"], ...guards },
    enabledMcpjsonServers: ["stackra"],
  });
  // An unused allow the root has already dropped is done: the app still allows none of them.
  const withoutUnused = {
    ...rootSettings,
    permissions: {
      ...rootSettings.permissions,
      allow: rootSettings.permissions.allow.filter((rule) => !UNUSED_ALLOWS.includes(rule)),
    },
  };
  assert.deepEqual(
    JSON.parse(transforms.claudeSettings(JSON.stringify(withoutUnused))).permissions.allow,
    ["mcp__stackra", "Bash(jq *)"],
  );
  // Figentra's name outside the guards is refused.
  assert.throws(
    () =>
      transforms.claudeSettings(
        JSON.stringify({ ...rootSettings, env: { ...rootSettings.env, OWNER: "figentra" } }),
      ),
    /outside the ask and deny guards/,
  );
});

test("a tool config names of .agents/ only the folders a minimal app may add later", () => {
  // The personas and the Encore reference are furniture, so their entries go, with the comments above them.
  assert.equal(
    transforms.withoutAgentPaths(
      'a\n// personas\n// of the team\n".agents/agents/**",\n// kept\n"dist",\n',
    ),
    'a\n// kept\n"dist",\n',
  );
  assert.equal(
    transforms.withoutAgentPaths("exclude:\n  - .agents/reference/**\nrun: x\n"),
    "exclude:\nrun: x\n",
  );
  // Of `.agents/`, a config names only a folder the app may add later; a rule or skill there is not app code.
  // The spelling config also names the agent guard, the one `.agents/` file the app has, for its own words.
  assert.equal(
    transforms.withoutAgentPaths('// skills\n".agents/skills/**",\n".agents/models.yaml",\n'),
    '// skills\n".agents/skills/**",\n',
  );
  for (const path of [".oxfmtrc.jsonc", ".oxlintrc.jsonc", "cspell.config.yaml", "lefthook.yml"])
    for (const [, glob] of text(path).matchAll(/"?(\.agents\/[^"\s,]+)"?/g))
      assert.ok(
        LATER_AGENT_PATHS.includes(glob) ||
          (path === "cspell.config.yaml" && glob === ".agents/hooks/guard.mjs"),
        `${path} names ${glob}, a folder the app may add`,
      );
  assert.doesNotMatch(text("lefthook.yml"), /^ {6}exclude:\n(?! {8}- )/m);
  // The app's oxfmt config: valid JSONC with no trailing comma, no example package (no `packages/`) and no drift check.
  const oxfmt = text(".oxfmtrc.jsonc");
  const config = JSON.parse(oxfmt.replaceAll(/^\s*\/\/.*$/gm, ""));
  assert.ok(config.ignorePatterns.some((glob) => glob.startsWith("services/example/")));
  assert.doesNotMatch(oxfmt, /example-drift|packages\/application\/example/);
  assert.throws(
    () => transforms.oxfmtConfig(`${read(".oxfmtrc.jsonc")}// see example-drift.mjs\n`),
    /\.oxfmtrc\.jsonc.*example-drift/,
  );
});

test("the manifest reader keeps to its YAML subset", () => {
  assert.deepEqual(
    readYamlSubset('a: 1\nb:\n  - "x" # c\n  - from: y\n    to: "z#"\nc:\n  d: e\n'),
    {
      a: 1,
      b: ["x", { from: "y", to: "z#" }],
      c: { d: "e" },
    },
  );
  assert.throws(() => readYamlSubset("a: [x]\n"), /unsupported YAML/);
  assert.throws(() => readYamlSubset("a: &x y\n"), /unsupported YAML/);
});
