#!/usr/bin/env node
/**
 * Stackra file contract:
 * Purpose: the starter profiles' derived overlays. `stackra create` (default profile `minimal`) writes an app that
 *          belongs to whoever creates it, so the root files that carry Figentra's own setup are replaced by clean
 *          copies under `starter/minimal/` (STA-2877). Most of them are derived here from their root file, so
 *          they never drift from it: package.json (no template-only layout allowances, release tooling or example
 *          drift check; UNLICENSED), pnpm-workspace.yaml (no Figentra scope), mise.toml (no Pulumi: the app's
 *          runway keeps its AWS block commented out), .mcp.yaml (the Stackra
 *          server only, its entry unchanged), .claude/settings.json (no bot identity, no Figentra permissions,
 *          no allow for a tool the app does not use, its own MCP server approved by name; every other guard kept,
 *          and only the hook that runs the agent guard),
 *          lefthook.yml (no build box), .github/workflows/ci.yml (no Figentra registry token, so the gate reads no
 *          credential; its two test steps stay as the root has them; no ruleset file or example drift check),
 *          CLAUDE.md (the one line that points at AGENTS.md), the oxfmt, oxlint and cspell configs (only the members
 *          the app has, and of `.agents/` only the folders it may add later, LATER_AGENT_PATHS) and the launch files
 *          `stackra gen` renders from the profile's own runways (.claude/launch.json and the `dev: ` tasks of
 *          .vscode/tasks.json: the dev servers of DEV_SERVERS), .vscode/settings.json and extensions.json (no
 *          OpenCode nesting, no Expo extension) and .gitattributes (no union merge of the changelogs Changesets
 *          writes). It also names Figentra's furniture (FURNITURE):
 *          the paths only the opt-in `internal` and `full` profiles write, the `.agents/` setup but its guard, and
 *          what a minimal app adds when it needs it (ON_DEMAND), written by those profiles only. The opt-in
 *          profiles keep Figentra's setup but none of this repository's own tooling (TEMPLATE_TOOLING, which they
 *          exclude), so their copies under `starter/internal/` and `starter/full/` drop the template's own text:
 *          package.json (the app's description, no drift check, no starter allowance), README.md and AGENTS.md (no
 *          starter profiles; `internal` starts from the minimal app's README.md, `full` takes
 *          the root README's sections one by one under its own head),
 *          the workflows' README.md and ci.yml (no smoke test, catalog bump or drift check), the oxfmt config, in
 *          `full` release.yml (no job that publishes this template) and the launch files (its two surfaces). An
 *          internal app also has no template brand images, root NOTICE, licence, changesets or package release
 *          (INTERNAL_LEFT_OUT; it does ship the Stackra banner and its notice, BRAND_MARKS, for its README), so its
 *          package.json is `UNLICENSED` and its CONTRIBUTING.md, pull request template and .gitattributes drop what
 *          names them. Of `docs/` it ships the two project guides (INTERNAL_GUIDES: the programming model and the
 *          test helpers, STA-3476), which its AGENTS.md and CONTRIBUTING.md link to; never the template guide. Every profile's spelling list (cspell.config.yaml) is written from the root one by
 *          `spellingOverlays`, after the other overlays: the app's own header, the root settings, the Stackra
 *          vocabulary and the app's name whole, and of the other words only those the profile's own checked files
 *          use.
 * Boundary: reads the root files and writes `starter/<profile>/<path>` (or, with `--check`, writes nothing and exits
 *           1 listing each overlay that differs from what it derives). A JSON or JSONC source carries
 *           OVERLAY_SUFFIX, so core's `json-configs` check, which allows those names only at fixed paths, has nothing
 *           to flag under `starter/`. Every transform finds each anchor it edits or throws (`edit`, `anchored`), so
 *           a reshaped root file fails loudly instead of shipping its root text; then a minimal transform refuses any
 *           Figentra token left over (FIGENTRA_TOKENS) and an opt-in one any mention of the template's own tooling. The hand-written overlays (README.md, AGENTS.md,
 *           .npmrc, runway.yaml) are listed in stackra.starter.yaml, not derived. JSON is compared
 *           parsed and Markdown without its layout, since oxfmt owns both layouts and the format check holds them; a
 *           write formats them through oxfmt under the target's name, with the workspace's oxfmt, or the
 *           mise-pinned one where no install has it. The root AGENTS.md is one `prettier-ignore` block, so its
 *           copies are compared byte for byte and their edited paragraphs refilled here (`refill`).
 * Runtime: node (built-ins only, so its test runs in the pre-release gate before any install)
 * Governing contract: Stackra ADR 0515 (decisions 5 and 6: the starter manifest and its profiles); STA-2877.
 *
 * Usage: `node .github/scripts/starter-overlays.mjs [--check]` from the repository root.
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, matchesGlob } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { pathToFileURL } from "node:url";

/** Where the minimal profile's overlay sources live (ADR 0515 decision 5). */
const OVERLAY_DIR = "starter/minimal";

/**
 * What a JSON or JSONC overlay source adds after its target's name. Core's `json-configs` check (`stackra validate`,
 * `@stackra/repo-checks` MUST_STAY_JSON and MUST_STAY_JSONC) walks every file git lists and allows a `.json` only by a
 * fixed name (package.json anywhere, `.claude/*.json` and `.vscode/*.json` at the root only) and a `.jsonc` only at
 * its root paths; a repository cannot exempt a path. `stackra create` copies an overlay source by whatever name the
 * manifest gives it and treats it as text by its bytes, so the app still gets the target's own name.
 */
const OVERLAY_SUFFIX = ".overlay";

/**
 * The overlay source of a target path: the same path under the profile's folder, with OVERLAY_SUFFIX when the
 * `json-configs` check would flag that name there.
 * @param dir - the profile's overlay folder, such as `starter/minimal`.
 * @param path - the target path in the app.
 * @returns the source path.
 * @example
 * overlaySource("starter/minimal", ".claude/launch.json"); // "starter/minimal/.claude/launch.json.overlay"
 */
function overlaySource(dir, path) {
  const flagged = /\.jsonc?$/.test(path) && !/(^|\/)package\.json$/.test(path);
  return `${dir}/${path}${flagged ? OVERLAY_SUFFIX : ""}`;
}

/** The MCP server a created app keeps: the framework's own. Any other is added by whoever wants it, not shipped. */
const OUTSIDE_MCP = ["stackra"];

/**
 * The dev servers of each profile whose launch files are derived: what `stackra gen` renders into
 * .claude/launch.json and the `dev: ` tasks of .vscode/tasks.json from the profile's runways. A minimal app has one:
 * its root runway turns on the console surface on Stackra's own line (`surfaces.console`, ADR 0515 decision 2,
 * STA-3663), it has no app member (no profile has `apps/`; owner, 2026-12-04), and gen at the pinned CLI leaves
 * services out of the launch files. An internal app has the same members but no surface (its runway is its own
 * copy, starter/internal/root-runway.yaml), so its launch file lists none; a full app has its root runway's two
 * surfaces. A hand-written entry would not survive: gen rewrites the file from the runways and `gen --check` fails
 * on a difference, so the minimal AGENTS.md says how an agent starts the API (`pnpm dev`, port 4000) instead, until
 * gen writes a services entry itself.
 */
const DEV_SERVERS = {
  minimal: ["surface-console"],
  internal: [],
  full: ["surface-console", "surface-landing"],
};

/**
 * The Stackra console line's package (`stackra/console@0`, ADR 0436 amendment of 2026-12-04): a minimal app installs
 * it so `stackra dev --surface console` serves the console from the app's own install, at the catalog's version.
 */
const CONSOLE_LINE = "@stackra/stackra-console";

/**
 * This repository's own tooling, which works only inside it: the overlay, pack and drift scripts with their tests,
 * the starter's create smoke test, the catalog bump (a daily job that pushes as Figentra's bot with a repository
 * secret, with its script and test), the secret-scan fingerprints of this repository's history, and the agent guard's
 * corpus (this repository's everyday commands and folders, which the guard's test reads only where the file is; an
 * app gets the guard and its test without it), and the test that holds the badges of this repository's READMEs to
 * their version sources (it reads `starter/`). `internal` and `full` take whole folders, so each `exclude`s every
 * entry here (the test holds the lists equal); `minimal` names none of them.
 */
const TEMPLATE_TOOLING = [
  ".github/scripts/starter-overlays.mjs",
  ".github/scripts/__tests__/starter-overlays.test.mjs",
  ".github/scripts/pack-starter.mjs",
  ".github/scripts/__tests__/pack-starter.test.mjs",
  ".github/scripts/example-drift.mjs",
  ".github/scripts/__tests__/example-drift.test.mjs",
  ".github/scripts/stackra-catalog.mjs",
  ".github/scripts/__tests__/stackra-catalog.test.mjs",
  ".github/workflows/catalog-latest.yml",
  ".github/workflows/starter-*.yml",
  ".gitleaksignore",
  ".github/scripts/__tests__/agent-guard-corpus.mjs",
  ".github/scripts/__tests__/readme-badges.test.mjs",
];

/**
 * The Stackra images a created app's README shows in its "Built with Stackra" block, and the notice that comes with
 * them: the Stackra banner of the template's front page (light and dark, rendered unmodified from the brand kit, in
 * the same `<picture>` markup; owner, 2026-12-04) and .github/assets/NOTICE, whose wording allows showing them
 * unmodified to say a project is built with Stackra. They live in `.github/assets/`, the one folder whose NOTICE
 * (and the root NOTICE's MIT exclusion) covers the Stackra brand images, so the same files reach every profile that
 * shows the block with the notice beside them.
 */
const BRAND_MARKS = [
  ".github/assets/NOTICE",
  ".github/assets/brand/readme-banner-light.png",
  ".github/assets/brand/readme-banner-dark.png",
];

/**
 * The template's own brand images, which no created app's README shows: the social preview GitHub shows for this
 * repository and the endorsed lockups. Figentra's furniture: only `full`, the whole template, writes them.
 */
const TEMPLATE_BRAND_IMAGES = [
  ".github/assets/social-preview.png",
  ".github/assets/brand/stackra-endorsed-*.svg",
];

/**
 * Tracked files no created app uses, so no profile writes them (owner, 2026-12-04: no file that is only a header).
 * The small horizontal Stackra mark, which the Built with Stackra block showed before the banner replaced it and no
 * other file of any profile names. osv-scanner.toml, the dependency scan's ignore list, which has no entry: the
 * scanner reads the file next to the lockfile only when it exists and runs the same without it, and an app's README
 * (minimal, internal) and SECURITY.md (internal, full) say how to add it when an advisory must be ignored. The
 * template keeps both. `minimal` does not include them, and `internal` and `full` exclude them (the test holds
 * `full`'s `exclude` equal to TEMPLATE_TOOLING followed by this list).
 */
const UNUSED_IN_APPS = [
  ".github/assets/brand/stackra-horizontal.light.en.svg",
  ".github/assets/brand/stackra-horizontal.dark.en.svg",
  "osv-scanner.toml",
];

/**
 * What `internal` leaves out besides TEMPLATE_TOOLING (owner's ruling, STA-2877): the template's own brand images
 * (TEMPLATE_BRAND_IMAGES) and the files no app uses (UNUSED_IN_APPS), the root NOTICE that excludes the brand images from the MIT licence, the licence itself
 * (an internal app is `UNLICENSED`), and the package release (the release workflow, the script its contracts job
 * runs; `.changeset/` is not in its `include`). It keeps the policies, the GitHub templates, the ruleset and the
 * code owners. The owner amended the ruling on 2026-12-04: an internal app ships the unmodified Stackra banner and
 * .github/assets/NOTICE (BRAND_MARKS), for its README's Built with Stackra block, and nothing else of
 * `.github/assets/`. The test holds its `exclude` equal to TEMPLATE_TOOLING followed by this list.
 */
const INTERNAL_LEFT_OUT = [
  ...TEMPLATE_BRAND_IMAGES,
  ...UNUSED_IN_APPS,
  "NOTICE",
  "LICENSE",
  ".github/workflows/release.yml",
  ".github/scripts/publish-service-contracts.sh",
];

/**
 * The project guides an internal app ships from `docs/` (STA-3476): the programming model and the test helpers, which
 * its AGENTS.md and CONTRIBUTING.md link to. They describe the app's own code, so they hold in a product repository
 * as they are. `docs/template-guide.md` stays out: it is the guide to this template (its profiles, its drift check,
 * its catalog bump), which only `full` writes. The test holds the profile's `include` to name exactly these.
 */
const INTERNAL_GUIDES = ["docs/programming-model.md", "docs/testing.md"];

/**
 * Figentra's furniture: the paths a minimal app never gets. Only `internal` and `full` write them. `.claude/settings.json`
 * is not here: the minimal profile writes its clean overlay instead.
 */
const FURNITURE = [
  "opencode.jsonc",
  ".github/CODEOWNERS",
  ".github/actions/**",
  // The template's own brand images; a minimal or internal app gets only BRAND_MARKS of `.github/assets/` (and no
  // app gets UNUSED_IN_APPS, which `minimal` does not include).
  ...TEMPLATE_BRAND_IMAGES,
  // The catalog bump opens its pull request as Figentra's bot, with Figentra's registry token.
  ".github/workflows/catalog-latest.yml",
  ".github/workflows/deploy.yml",
  ".github/workflows/release.yml",
  ".github/workflows/README.md",
  ".github/scripts/pack-starter.mjs",
  ".github/scripts/publish-service-contracts.sh",
  ".github/scripts/stackra-catalog.mjs",
  ".github/scripts/starter-overlays.mjs",
  ".github/scripts/__tests__/deploy-workflow.test.mjs",
  ".github/scripts/__tests__/pack-starter.test.mjs",
  ".github/scripts/__tests__/stackra-catalog.test.mjs",
  ".github/scripts/__tests__/starter-overlays.test.mjs",
  // Figentra's house rule that every commentable file opens with the four-field header; its allow-list names
  // Figentra's own files, so a minimal app, whose files are its own, does not get it.
  ".github/scripts/__tests__/file-headers.test.mjs",
  // The check of the editor schemas and trust list; its record of the schema files each package ships is kept
  // in step with Figentra's catalog bumps.
  ".github/scripts/__tests__/editor-schemas.test.mjs",
  // The Stackra brand notice, the template's own guide, and the check that holds the template's examples equal to
  // what `stackra new` writes.
  "NOTICE",
  "docs/**",
  ".github/scripts/example-drift.mjs",
  ".github/scripts/__tests__/example-drift.test.mjs",
  // The whole agent setup: the personas, model routing, Encore reference, process rules and skills of Stackra's own
  // team, and the copies of the framework's rules and skills. A created app gets the framework's rules, skills and
  // sub-agents from installed packages once those exist, never as copies; until then its one `.agents/` file is the
  // agent guard (.agents/hooks/guard.mjs) that its settings hook runs. The OpenCode setup goes with opencode.jsonc.
  ".agents/*",
  ".agents/!(hooks)/**",
  ".agents/hooks/!(guard.mjs)",
  ".agents/hooks/*/**",
  ".opencode/**",
];

/**
 * The `.agents/` folders an app may add later, so the tool configs keep their ignore entry for them: `stackra add`
 * installs a skill under `.agents/skills/<name>/`, and a rule the app writes goes in `.agents/rules/`. Neither is
 * reformatted or linted as the app's own code. Every other `.agents/` entry of a root tool config is dropped.
 */
const LATER_AGENT_PATHS = [".agents/rules/**", ".agents/skills/**"];

/**
 * What a minimal app adds when it needs it: written only by the opt-in `internal` and `full` profiles. The app is
 * proprietary until it picks a licence (its package.json says UNLICENSED); an app that publishes no package records
 * no release notes (changesets); the contribution and security policies, the issue and pull request templates and
 * the branch ruleset are the project's own to write; the lock of external manifests is written when the first
 * external producer is pinned.
 */
const ON_DEMAND = [
  ".changeset/**",
  "CONTRIBUTING.md",
  "LICENSE",
  "SECURITY.md",
  "stackra.lock.yaml",
  ".github/ISSUE_TEMPLATE/**",
  ".github/pull_request_template.md",
  ".github/rulesets/**",
];

/**
 * Text that marks Figentra's setup or its own process; no derived overlay may hold it. The retired Figentra Flow, the
 * Figentra registry and code owners, the bot and its scripts, Linear, delegation, Figentra's build box, its
 * infrastructure repository and its secrets vendor, and the ids of Figentra's own issues and decisions (an app's
 * developer cannot open them; an ADR number stays, the ADRs are published).
 */
const FIGENTRA_TOKENS = [
  "fflow",
  "Figentra Flow",
  ".flow/",
  "flow.config.json",
  "@figentra-oss",
  '"@figentra/*"',
  "figentra-usr",
  "figentra/secrets",
  "figentra/sta-",
  "registry-auth",
  "stackra-bot",
  "STACKRA_BOT",
  "id-token",
  /\bbot(?::gh|:git|:token|-token)/,
  "pnpm linear",
  "linear.app",
  "linear-release",
  /figentra (agents|linear|delegate|bot)\b/,
  ".agents/agents/",
  // Of `.agents/hooks/`, only the agent guard reaches an app.
  /\.agents\/hooks\/(?!guard\.mjs\b)/,
  ".agents/reference/",
  "ci-box",
  "on the box",
  "box run",
  "STA-2064",
  "figentra/infra",
  "Infisical",
  /\bSTA-\d/,
  /\bD16\b/,
  /\bstackra-\d{2}\b/,
];

/** The path with each segment's leading dot dropped, as `stackra create` matches (`*` never matches a dot file). */
const stripDots = (path) => path.replaceAll(/(^|\/)\./g, "$1");

/**
 * Whether a path matches one of the globs, with `stackra create`'s semantics (Node `path.matchesGlob` on dot-stripped
 * paths).
 * @param path - a POSIX path from the repository root.
 * @param globs - POSIX globs from the repository root.
 * @returns true when one glob matches.
 * @example
 * matchesAny(".github/CODEOWNERS", [".github/**"]); // true
 */
function matchesAny(path, globs) {
  return globs.some((glob) => matchesGlob(stripDots(path), stripDots(glob)));
}

/**
 * Reads the subset of YAML stackra.starter.yaml is written in: block mappings and sequences, plain or quoted
 * scalars, whole-line and trailing comments. Anything else (flow collections, anchors, multi-line scalars) is
 * refused, so a reshaped manifest fails here instead of being misread.
 * @param text - the manifest's text.
 * @returns the parsed value.
 * @throws Error on a construct outside the subset.
 * @example
 * readYamlSubset("a:\n  - x\n"); // { a: ["x"] }
 */
function readYamlSubset(text) {
  const lines = [];
  for (const [index, raw] of text.split("\n").entries()) {
    const content = stripComment(raw).trimEnd();
    if (content.trim() === "") continue;
    const indent = content.length - content.trimStart().length;
    lines.push({ indent, body: content.trimStart(), line: index + 1 });
  }
  let at = 0;
  const scalar = (entry, value) => {
    if (/^[[{&*!|>]/.test(value)) fail(entry, `unsupported YAML: ${value}`);
    if (value.startsWith('"')) return JSON.parse(value);
    if (value.startsWith("'")) return value.slice(1, -1).replaceAll("''", "'");
    if (/^-?\d+$/.test(value)) return Number(value);
    return value;
  };
  const pair = (entry, body) => {
    const match = /^("[^"]*"|'[^']*'|[^:]+?):(?:\s+(.*))?$/.exec(body);
    if (match === null) fail(entry, `expected "key: value", got ${body}`);
    return [scalar(entry, match[1]), match[2]];
  };
  const block = (indent) => {
    const first = lines[at];
    if (first.body.startsWith("- ") || first.body === "-") {
      const list = [];
      while (at < lines.length && lines[at].indent === indent && lines[at].body.startsWith("-")) {
        const entry = lines[at];
        const rest = entry.body.slice(1).trimStart();
        if (rest === "") fail(entry, "an empty sequence item");
        if (/^("[^"]*"|'[^']*'|[^:"']+):(\s|$)/.test(rest)) {
          // A mapping item: its first pair sits on the dash line, the rest two columns deeper.
          lines[at] = { indent: indent + 2, body: rest, line: entry.line };
          list.push(block(indent + 2));
        } else {
          list.push(scalar(entry, rest));
          at += 1;
        }
      }
      return list;
    }
    const map = {};
    while (at < lines.length && lines[at].indent === indent && !lines[at].body.startsWith("- ")) {
      const entry = lines[at];
      const [key, value] = pair(entry, entry.body);
      at += 1;
      if (value !== undefined && value !== "") map[key] = scalar(entry, value);
      else if (at < lines.length && lines[at].indent > indent) map[key] = block(lines[at].indent);
      else map[key] = null;
    }
    return map;
  };
  const value = block(0);
  if (at < lines.length) fail(lines[at], "unexpected indentation");
  return value;
}

/** Refuses a manifest line. */
function fail(entry, why) {
  throw new Error(`stackra.starter.yaml line ${entry.line}: ${why}`);
}

/** The line without a comment: a `#` at its start or after a space, outside quotes. */
function stripComment(line) {
  let quote = "";
  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    if (quote !== "") {
      if (char === quote) quote = "";
    } else if (char === '"' || char === "'") quote = char;
    else if (char === "#" && (i === 0 || /\s/.test(line[i - 1]))) return line.slice(0, i);
  }
  return line;
}

/** A file of the starter, or of its own tooling or vault binding, that `stackra create` never copies. */
const never = (path) =>
  path === "stackra.starter.yaml" ||
  path === "pnpm-lock.yaml" ||
  path === ".infisical.yaml" ||
  path.startsWith("starter/");

/**
 * The files a profile writes, by target path: each tracked file its `include` globs match and its `exclude` globs do
 * not (minus the files `stackra create` never copies), then each overlay target, mapped to the starter file it comes
 * from. An overlay is written even over an excluded path, as `create` does.
 * @param manifest - the parsed stackra.starter.yaml.
 * @param profile - the profile's name.
 * @param tracked - the template's tracked paths.
 * @returns target path to source path.
 * @throws Error on an unknown profile.
 * @example
 * profileFiles(manifest, "minimal", ["README.md"]).get("README.md"); // "starter/minimal/README.md"
 */
function profileFiles(manifest, profile, tracked) {
  const spec = manifest.profiles?.[profile];
  if (spec === undefined) throw new Error(`stackra.starter.yaml has no profile ${profile}`);
  const files = new Map();
  for (const path of tracked)
    if (!never(path) && matchesAny(path, spec.include) && !matchesAny(path, spec.exclude ?? []))
      files.set(path, path);
  for (const [target, source] of Object.entries(spec.overlay ?? {})) files.set(target, source);
  return files;
}

/**
 * Refuses a root file that lacks what a transform edits: each name is an anchor the transform looked for and did not
 * find, so a reshaped root file fails here instead of shipping its root text.
 * @param path - the overlay's target path, for the message.
 * @param missing - the anchors not found.
 * @throws Error naming them, when there is one.
 */
function anchored(path, missing) {
  if (missing.length > 0)
    throw new Error(
      `${path}: the root file changed shape and has no ${missing.join(", ")}; teach ` +
        `.github/scripts/starter-overlays.mjs the new shape`,
    );
}

/** The step of the root `validate` script that runs the template's example drift check. */
const DRIFT_STEP = " && node .github/scripts/example-drift.mjs";

/**
 * The layout allowances of the root package.json a profile copy edits, as anchors: those `stackra.layout.allow` lacks.
 * @param allow - the root's `stackra.layout.allow`, or undefined.
 * @returns the missing keys, named for the message.
 */
const layoutKeys = (allow) =>
  ["stackra.starter.yaml", "starter"]
    .filter((key) => !(key in (allow ?? {})))
    .map((key) => `stackra.layout.allow.${key}`);

/**
 * Refuses any Figentra token in a derived overlay.
 * @param path - the overlay's target path, for the message.
 * @param text - the derived text.
 * @returns the text.
 * @throws Error naming the token and the root file to look at.
 */
function clean(path, text) {
  const left = FIGENTRA_TOKENS.filter((token) =>
    typeof token === "string" ? text.includes(token) : token.test(text),
  ).map(String);
  if (left.length > 0)
    throw new Error(
      `${path}: the root file changed shape and its outside copy still holds ${left.join(", ")}; teach ` +
        `.github/scripts/starter-overlays.mjs the new shape`,
    );
  return text;
}

/**
 * package.json for the app: its own description, UNLICENSED until it picks a licence, without the template-only
 * layout allowances (so with none: the app has no folder the layout check would refuse), the release tooling
 * (changesets, ON_DEMAND), the SBOM script and the example drift check. The `sbom` script and its
 * `@cyclonedx/cyclonedx-npm` dependency go because only a release workflow runs them (`npm run sbom` in the
 * template's and the full app's release.yml) and a minimal app has none. The workspace catalog keeps the
 * `release` entry, as it keeps the changesets ones: an unused catalog entry installs nothing. It adds the console
 * line's package (CONSOLE_LINE, from `catalog:stackra`), which the minimal runway's console surface is served from
 * (STA-3663); the template itself names no `stackra/*` surface, so its own package.json does not install it.
 * @param source - the root package.json.
 * @returns the minimal app's package.json.
 */
function packageJson(source) {
  const value = JSON.parse(source);
  const allow = value.stackra?.layout?.allow;
  const scripts = ["changeset", "changeset:status", "sbom"];
  const devDependencies = [
    "@changesets/changelog-git",
    "@changesets/cli",
    "@cyclonedx/cyclonedx-npm",
  ];
  anchored("package.json", [
    ...["description", "license"].filter((key) => !(key in value)),
    ...scripts.filter((name) => !(name in (value.scripts ?? {}))).map((name) => `script ${name}`),
    ...(value.scripts?.validate?.includes(DRIFT_STEP) ? [] : ["the validate script's drift step"]),
    ...devDependencies.filter((name) => !(name in (value.devDependencies ?? {}))),
    ...layoutKeys(allow),
  ]);
  value.description = APP_DESCRIPTION;
  value.license = "UNLICENSED";
  for (const name of scripts) Reflect.deleteProperty(value.scripts, name);
  // The drift check holds the template's examples equal to `stackra new`; an app's members are its own.
  value.scripts.validate = value.scripts.validate.replace(DRIFT_STEP, "");
  for (const name of devDependencies) Reflect.deleteProperty(value.devDependencies, name);
  // The console surface's line (STA-3663), in code-point order as pnpm keeps dependencies.
  value.devDependencies = Object.fromEntries(
    Object.entries({ ...value.devDependencies, [CONSOLE_LINE]: "catalog:stackra" }).toSorted(
      ([a], [b]) => (a < b ? -1 : a > b ? 1 : 0),
    ),
  );
  delete allow["stackra.starter.yaml"];
  delete allow.starter;
  if (Object.keys(allow).length === 0) delete value.stackra.layout.allow;
  if (Object.keys(value.stackra.layout).length === 0) delete value.stackra.layout;
  const text = `${JSON.stringify(value, null, 2)}\n`;
  return clean(
    "package.json",
    refuse("package.json", text, ["example-drift", "changeset", "sbom", "cyclonedx"]),
  );
}

/** The root mise.toml's Pulumi pin, with the comment above it. */
const PULUMI_PIN =
  /^# Pulumi CLI for the root runway's infrastructure;[^\n]*\n(?:#[^\n]*\n)*"aqua:pulumi\/pulumi" = "[^"]+"\n/m;

/**
 * mise.toml for a minimal app: the root's pins without Pulumi, which only deploys infrastructure. Safe at the pinned
 * CLI (0.34.0): `stackra doctor`, and the quick doctor `stackra dev` runs first, ask for the pulumi CLI only when the
 * root runway names `providers.aws` (doctorNeeds' `infra` need), and the minimal runway names no AWS account; its
 * `mise tools` check fails on any pin mise has not installed, so a pin the app never uses stopped `pnpm dev` and
 * `pnpm run doctor` on a machine without Pulumi. No other check reads it (`tool-pins` reads only `npm:` pins).
 * @param source - the root mise.toml.
 * @returns the minimal app's mise.toml.
 */
function miseToml(source) {
  const text = edit("mise.toml", source, [
    [
      PULUMI_PIN,
      "# No Pulumi: it deploys infrastructure, and this app's runway.yaml keeps `providers.aws` commented out, so\n" +
        "# `stackra doctor` does not ask for it. Pin it here when you uncomment that block.\n",
    ],
  ]);
  return clean("mise.toml", refuse("mise.toml", text, ['"aqua:pulumi']));
}

/** pnpm-workspace.yaml without the Figentra scope's release-age exemption and Figentra's build box. */
function pnpmWorkspace(source) {
  const text = edit("pnpm-workspace.yaml", source, [
    [/^ {2}- "@figentra\/\*"\n/m, ""],
    [
      "; it warns, and installs run on the box and in CI.",
      "; it warns, and you run `pnpm install` yourself.",
    ],
    // A minimal app has no example package; the `packages/*/*` globs stay for the ones it adds.
    [
      "Workspace members (the example service and package) are `workspace:*`",
      "Workspace members (the example service) are `workspace:*`",
    ],
  ]);
  return clean("pnpm-workspace.yaml", text);
}

/** .mcp.yaml with the outside servers only, each entry byte for byte as the root has it. */
function mcpYaml(source) {
  const lines = source.split("\n");
  const start = lines.indexOf("mcpServers:");
  if (start < 0) throw new Error(".mcp.yaml: no mcpServers mapping");
  const entries = new Map();
  let name;
  for (const line of lines.slice(start + 1)) {
    const head = /^ {2}([A-Za-z0-9_-]+):\s*$/.exec(line);
    if (head !== null) {
      name = head[1];
      entries.set(name, [line]);
    } else if (name !== undefined && line !== "") entries.get(name).push(line);
  }
  const missing = OUTSIDE_MCP.filter((server) => !entries.has(server));
  if (missing.length > 0) throw new Error(`.mcp.yaml: no ${missing.join(", ")} server`);
  const kept = [...entries.keys()].filter((server) => OUTSIDE_MCP.includes(server));
  const text = [
    // A house file header (the owner's docblock rule), written for the app rather than taken from the root's.
    "# Stackra file contract:",
    "# Purpose: the MCP servers this app's coding agents use: Stackra's own (`stackra mcp`). `stackra mcp",
    "#          sync` (run by `prepare`) renders the gitignored .mcp.json from this file; add a server",
    "#          here and run it again.",
    "# Boundary: server definitions only. Pin every npx package to an exact version (Stackra ADR 0019);",
    "#           never write a token, key or secret value here (ADR 0173). A remote server signs in with",
    "#           OAuth on first use.",
    "# Runtime: node",
    "# Governing contract: Stackra ADR 0282 (decisions 9 and 10), ADR 0019, ADR 0173",
    "#",
    "# stackra: the Stackra CLI's own server, run from the workspace install (`pnpm exec`).",
    "mcpServers:",
    ...kept.flatMap((server) => entries.get(server)),
    "",
  ].join("\n");
  return clean(".mcp.yaml", text);
}

/** The MCP server a permission rule names (`mcp__<server>` or `mcp__<server>__<tool>`), if any. */
const server = (rule) => /^mcp__(.+?)(?:__|$)/.exec(rule)?.[1];

/** The agent guard every profile writes, which the settings hook runs. */
const AGENT_GUARD = ".agents/hooks/guard.mjs";

/**
 * The settings' hooks with only the hook commands that run the agent guard, or undefined when none is left.
 * @param hooks - the settings' `hooks` value.
 * @returns the hooks to keep.
 */
function guardHooks(hooks) {
  const kept = {};
  for (const [event, groups] of Object.entries(hooks ?? {})) {
    const left = (Array.isArray(groups) ? groups : [])
      .map((group) => ({
        ...group,
        // Exec form names the script in `args`; shell form, in `command`.
        hooks: (group.hooks ?? []).filter((hook) =>
          [hook.command, ...(hook.args ?? [])].join(" ").includes(AGENT_GUARD),
        ),
      }))
      .filter((group) => group.hooks.length > 0);
    if (left.length > 0) kept[event] = left;
  }
  return Object.keys(kept).length > 0 ? kept : undefined;
}

/**
 * The root's allow rules for tools a minimal app neither ships nor uses: Cloudflare's and Expo's CLIs, Infisical (its
 * CLI and docs), Swift's Mint runner and OpenCode's docs. Their ask and deny guards stay. Also (permissions audit,
 * 2026-12-04, owner's approval): `docker build` (the app has no Dockerfile), the Encore CLI (Encore is the hidden
 * engine; the app's agents run `pnpm dev`, `pnpm test` and `pnpm db:*`, and `encore db conn-uri` prints a database
 * password; Encore's docs stay, for the engine's own errors), Expo's and the AI SDK's docs (no mobile app and no AI
 * SDK in the app) and shfmt (not in the app's toolchain, and the app has no shell scripts). The root keeps all five.
 */
const UNUSED_ALLOWS = [
  "Bash(mint *)",
  "WebFetch(domain:opencode.ai)",
  "WebFetch(domain:infisical.com)",
  "Bash(infisical *)",
  "Bash(wrangler *)",
  "Bash(eas *)",
  // Permissions audit, 2026-12-04: the five allows below are the root's, unused by a minimal app (see above).
  "Bash(docker build *)",
  "Bash(encore *)",
  "WebFetch(domain:docs.expo.dev)",
  "WebFetch(domain:ai-sdk.dev)",
  "Bash(shfmt *)",
];

/** An allow of Figentra's own setup: its CLI, the bot and its scripts, Linear through its script, Flow. */
const FIGENTRA_RULE = /figentra|\bbot[:-]|pnpm linear|linear\.app|fflow|\.flow\//i;

/**
 * The one allow naming Figentra that a minimal app keeps, by exact match: the framework's public docs host, which
 * every app reads (owner's approval, 2026-12-04).
 */
const DOCS_ALLOW = "WebFetch(domain:docs.stackra.figentra.com)";

/** The guard tiers: a minimal app keeps every rule of both, whatever tool it names. */
const GUARDS = new Set(["ask", "deny"]);

/**
 * .claude/settings.json with only the agent guard's hook, without the bot identity, and without the allows of
 * Figentra's own setup (FIGENTRA_RULE, but for DOCS_ALLOW), of tools the app does not use (UNUSED_ALLOWS) or of MCP
 * servers it does not ship (only OUTSIDE_MCP's are allowed). Every ask and deny rule of the root stays, Figentra's
 * bot, Linear and secrets import guards included: a guard on a tool the app has not installed costs nothing, it must
 * be there on the day the app adds the tool, and only the owner drops one. In place of the root's approval of every
 * project MCP server, the app approves its own servers by name (`enabledMcpjsonServers`: OUTSIDE_MCP), so the first
 * session does not stop on the server approval prompt; Claude Code applies it only once the folder is trusted.
 * @param source - the root .claude/settings.json.
 * @returns the app's settings.
 * @throws Error when the root has none of the rules a drop names, or when Figentra's name is left outside the guards.
 */
function claudeSettings(source) {
  const value = JSON.parse(source);
  const identity = [
    "GIT_AUTHOR_NAME",
    "GIT_AUTHOR_EMAIL",
    "GIT_COMMITTER_NAME",
    "GIT_COMMITTER_EMAIL",
  ];
  const allow = value.permissions?.allow ?? [];
  anchored(".claude/settings.json", [
    ...("enableAllProjectMcpServers" in value ? [] : ["enableAllProjectMcpServers"]),
    ...identity.filter((key) => !(key in (value.env ?? {}))).map((key) => `env.${key}`),
    ...(allow.some((rule) => FIGENTRA_RULE.test(rule))
      ? []
      : [`an allow matching ${FIGENTRA_RULE}`]),
  ]);
  // Only the hook that runs the agent guard ships, as the profile writes the guard; any other root hook names a
  // script of this repository. A post-condition, not an anchor: a root with no guard hook ships none.
  value.hooks = guardHooks(value.hooks);
  if (value.hooks === undefined) delete value.hooks;
  delete value.enableAllProjectMcpServers;
  // The app's own MCP servers by name: what its `.mcp.yaml` ships (mcpYaml keeps OUTSIDE_MCP only).
  value.enabledMcpjsonServers = [...OUTSIDE_MCP];
  for (const key of identity) Reflect.deleteProperty(value.env, key);
  // An unused allow the root has already dropped is done, not an error: the app must not allow it either way.
  if (Array.isArray(value.permissions?.allow))
    value.permissions.allow = allow.filter(
      (rule) =>
        (rule === DOCS_ALLOW || !FIGENTRA_RULE.test(rule)) &&
        !UNUSED_ALLOWS.includes(rule) &&
        (server(rule) === undefined || OUTSIDE_MCP.includes(server(rule))),
    );
  const text = `${JSON.stringify(value, null, 2)}\n`;
  // The guards name Figentra's bot, Linear and secrets tools on purpose, and DOCS_ALLOW is the framework's docs host;
  // everything else must be the app's own.
  const outside = JSON.stringify({
    ...value,
    permissions: Object.fromEntries(
      Object.entries(value.permissions ?? {})
        .filter(([tier]) => !GUARDS.has(tier))
        .map(([tier, rules]) => [
          tier,
          Array.isArray(rules) ? rules.filter((rule) => rule !== DOCS_ALLOW) : rules,
        ]),
    ),
  });
  if (/figentra/i.test(outside))
    throw new Error(
      ".claude/settings.json: Figentra's name is left outside the ask and deny guards",
    );
  clean(".claude/settings.json", outside);
  return text;
}

/** lefthook.yml with only the agent folders the app may add later, and without Figentra's build box. */
function lefthook(source) {
  // Figentra cites a run on its build box when a Mac cannot read the registry; an app's pull request runs the gate.
  let text = edit("lefthook.yml", agentConfig("lefthook.yml")(source), [
    [
      "; the PR must cite a box run for this commit",
      "; the Quality Gate runs gen --check on the pull request",
    ],
  ]);
  // An `exclude:` whose every entry went has nothing under it: a clean-up of the result, not an anchor.
  text = text.replace(/^ {6}exclude:\n(?! {8}- )/m, "");
  return clean("lefthook.yml", text);
}

/**
 * The Quality Gate without Figentra's registry token: @stackra/* installs anonymously, so the gate reads no credential
 * and asks for no OIDC token. Every check, the two test steps included, stays as the root has it.
 */
function ciWorkflow(source) {
  const text = edit(".github/workflows/ci.yml", source, [
    [
      /The one\n# {11}credential is the Stackra registry read token \(\.github\/actions\/registry-auth, from the\n# {11}vault over GitHub OIDC, so the gate job has id-token: write\)\. /,
      "It reads no\n#           credential: @stackra/* installs anonymously from the Stackra registry. ",
    ],
    // Where Figentra runs its own tests is Figentra's business; the switch itself stays.
    [
      / \(Figentra's own repositories run them on\n# {11}the testbed, STA-2064\); a product created from this template runs them\./,
      ".",
    ],
    [
      /Nothing in the gate writes to the repository; its only OIDC use\n# is the registry read token\./,
      "Nothing in the gate writes to the repository or asks for a token.",
    ],
    [/^ {6}id-token: write.*\n/m, ""],
    [
      /^ {6}# The Stackra registry read token in ~\/\.npmrc.*\n {6}# \.github\/actions\/registry-auth\.\n/m,
      "",
    ],
    // The step and its `with:` block (the vault identities it passes on).
    [
      /^ {6}- name: Registry auth\n {8}uses: \.\/\.github\/actions\/registry-auth\n(?: {8}with:\n(?: {10}.*\n)+)?\n/m,
      "",
    ],
    // The ruleset file is on demand (ON_DEMAND); whatever branch rule the app sets up names the job.
    [
      /The main ruleset \(\.github\/rulesets\/main\.json\)\n# {10}requires the `Quality Gate` job by name, so keep that name unchanged\./,
      "A branch rule that requires this check names\n#          the `Quality Gate` job, so keep that name unchanged.",
    ],
    [
      /itself is off until the ruleset gains a merge_queue rule/,
      "itself is off until a branch ruleset gains a merge_queue rule",
    ],
    // The example drift check is the template's own (FURNITURE).
    [
      /# `stackra validate` \(the root and member runways, the structure\), then the example drift check\./,
      "# `stackra validate`: the root and member runways and the structure.",
    ],
  ]);
  return clean(
    ".github/workflows/ci.yml",
    refuse(".github/workflows/ci.yml", text, [
      ".github/rulesets",
      "example drift",
      "example-drift",
    ]),
  );
}

/**
 * .claude/launch.json as `stackra gen` renders it from the profile's own runways: the profile's dev servers
 * (DEV_SERVERS) only. The root's copy describes the whole template (its two surfaces), which
 * `stackra validate` would report stale in the app.
 * @param source - the root .claude/launch.json.
 * @param names - the dev servers the profile has, in order.
 * @returns the app's launch file.
 * @throws Error when the root file has no `configurations` list, or no configuration for one of the names (a
 *         profile with no dev server, as `minimal`, still needs the list gen writes).
 */
function launchJson(source, names = DEV_SERVERS.minimal) {
  const value = JSON.parse(source);
  if (!Array.isArray(value.configurations))
    throw new Error(".claude/launch.json: no configurations list");
  const byName = new Map((value.configurations ?? []).map((entry) => [entry.name, entry]));
  const missing = names.filter((name) => !byName.has(name));
  if (missing.length > 0)
    throw new Error(`.claude/launch.json: no configuration for ${missing.join(", ")}`);
  const configurations = names.map((name) => byName.get(name));
  return `${JSON.stringify({ version: value.version, configurations }, null, 2)}\n`;
}

/**
 * .vscode/settings.json for a minimal app: the file nesting does not name OpenCode's config, which the app does not
 * have (Figentra's OpenCode setup is FURNITURE).
 * @param source - the root .vscode/settings.json.
 * @returns the app's settings.
 */
function vscodeSettings(source) {
  const text = edit(".vscode/settings.json", source, [
    ['".mcp.yaml": ".mcp.json, opencode.jsonc"', '".mcp.yaml": ".mcp.json"'],
    // No opencode.jsonc, so no trusted host for its schema.
    [/^ {4}\/\/ opencode\.jsonc names .*\n {4}"https:\/\/opencode\.ai\/": true,\n/m, ""],
  ]);
  return refuse(".vscode/settings.json", text, ["opencode"]);
}

/**
 * .vscode/extensions.json for a minimal app: no Expo extension, since the app has no mobile app.
 * @param source - the root .vscode/extensions.json.
 * @returns the app's extension recommendations.
 */
function vscodeExtensions(source) {
  const text = edit(".vscode/extensions.json", source, [
    ["// UI: Tailwind v4 / Uniwind class names, Expo", "// UI: Tailwind v4 / Uniwind class names"],
    [/^ {4}"expo\.vscode-expo-tools",\n/m, ""],
  ]);
  return refuse(".vscode/extensions.json", text, ["expo"]);
}

/**
 * .vscode/tasks.json as `stackra gen` renders it from the profile's own runways: every task the root has, except
 * the `dev: ` tasks of anything but the profile's dev servers (DEV_SERVERS), written as gen writes it (the leading
 * `//` header lines, then the document as two-space JSON, and a final newline).
 * @param source - the root .vscode/tasks.json.
 * @param names - the dev servers the profile has.
 * @returns the app's tasks file.
 * @throws Error when the root file has no `tasks` list or no `dev: ` task for one of the names.
 */
function vscodeTasks(source, names = DEV_SERVERS.minimal) {
  const lines = source.split("\n");
  const body = lines.findIndex((line) => !line.startsWith("//"));
  const document = JSON.parse(lines.slice(body).join("\n"));
  if (!Array.isArray(document.tasks)) throw new Error(".vscode/tasks.json: no tasks list");
  const kept = new Set(names.map((name) => `dev: ${name}`));
  const labels = new Set((document.tasks ?? []).map((task) => task.label));
  const missing = [...kept].filter((label) => !labels.has(label));
  if (missing.length > 0) throw new Error(`.vscode/tasks.json: no task ${missing.join(", ")}`);
  document.tasks = document.tasks.filter(
    (task) => !String(task.label).startsWith("dev: ") || kept.has(task.label),
  );
  return `${[...lines.slice(0, body), JSON.stringify(document, null, 2)].join("\n")}\n`;
}

/**
 * CLAUDE.md as the root's file header, then the one line that points at AGENTS.md, without the root's spelling and
 * formatter guards.
 */
function claudeMd(source) {
  if (!/^@AGENTS\.md$/m.test(source)) throw new Error("CLAUDE.md: no @AGENTS.md line");
  // The header comment keeps the file's explanation in the app (the owner's docblock rule).
  const header = /^<!--\nStackra file contract:\n[\s\S]*?\n-->\n/.exec(source)?.[0];
  if (header === undefined) throw new Error("CLAUDE.md: no file header comment");
  return clean("CLAUDE.md", `${header}\n@AGENTS.md\n`);
}

/** An ignore-list line that names an `.agents/` path: `"x",` in JSONC, `- "x"` or `- x` in YAML. */
const AGENT_ENTRY = /^\s*(?:- )?"?(\.agents\/[^"\s,]+)"?,?$/;

/** A whole-line comment, JSONC or YAML. */
const COMMENT_LINE = /^\s*(?:\/\/|#)/;

/** Whether a tool config keeps its entry for an `.agents/` glob: only for a folder the app may add later. */
const hasAgentPath = (glob) => LATER_AGENT_PATHS.includes(glob);

/**
 * A tool config whose ignore lists name, of `.agents/`, only the folders a minimal app may add later
 * (LATER_AGENT_PATHS). Every other agent entry goes, and the comment lines directly above a run of entries go with it
 * when none of the run stays.
 * @param text - the config's text (JSONC or YAML).
 * @returns the text without those lines.
 * @example
 * withoutAgentPaths('// personas\n".agents/agents/**",\n"dist",'); // '"dist",'
 */
function withoutAgentPaths(text) {
  const lines = text.split("\n");
  const out = [];
  for (let at = 0; at < lines.length;) {
    let comments = at;
    while (comments < lines.length && COMMENT_LINE.test(lines[comments])) comments += 1;
    let entries = comments;
    while (entries < lines.length && AGENT_ENTRY.test(lines[entries])) entries += 1;
    if (entries === comments) {
      out.push(lines[at]);
      at += 1;
      continue;
    }
    const kept = lines
      .slice(comments, entries)
      .filter((line) => hasAgentPath(AGENT_ENTRY.exec(line)[1]));
    if (kept.length > 0) out.push(...lines.slice(at, comments), ...kept);
    at = entries;
  }
  return out.join("\n");
}

/**
 * `withoutAgentPaths` for one root tool config, which must name an `.agents/` path a minimal app does not keep: a
 * config with none left to drop has changed shape.
 * @param path - the config's target path, for the message.
 * @returns the transform.
 */
const agentConfig = (path) => (source) => {
  const text = withoutAgentPaths(source);
  anchored(path, text === source ? ["`.agents/` entry a minimal app drops"] : []);
  return text;
};

/**
 * The oxfmt config for the app: the example service's ignore (with the example package's in `full`) without the
 * template's drift check. A minimal app keeps only the agent folders it may add later and has no example package
 * (no `packages/`); `internal` keeps the agent setup and has no `packages/` either; `full` keeps both.
 * @param source - the root .oxfmtrc.jsonc.
 * @param options - `agents`: keep every `.agents/` entry; `packages`: keep the example package's ignore.
 * @returns the app's config, valid JSONC with no trailing comma.
 * @throws Error when the result still names the drift check, or the example package it must not keep.
 */
function oxfmtConfig(source, { agents = false, packages = false } = {}) {
  const text = edit(".oxfmtrc.jsonc", agents ? source : agentConfig(".oxfmtrc.jsonc")(source), [
    ...(packages ? [] : [[/,\n {4}"packages\/application\/example\/\{[^"\n]*\}"\n/, "\n"]]),
    [
      / {4}\/\/ the examples' files exactly as `stackra new` writes them; \.github\/scripts\/example-drift\.mjs\n {4}\/\/ holds them byte-equal to the cli template, so formatting them would fail that check\n/,
      packages
        ? "    // the examples' files as `stackra new` writes them; `stackra create` renames text without\n" +
          "    // reformatting, so a table in them can be misaligned after a rename; never formatted\n"
        : "    // the example service's files as `stackra new` writes them; `stackra create` renames text\n" +
          "    // without reformatting, so a table in them can be misaligned after a rename; never formatted\n",
    ],
  ]);
  return refuse(".oxfmtrc.jsonc", text, [
    "example-drift",
    ...(packages ? [] : ["packages/application/example"]),
  ]);
}

/**
 * A pattern for a phrase of a root file that matches it however the formatter wrapped it: each run of spaces in the
 * phrase matches any run of whitespace, line breaks included.
 * @param text - the phrase, as plain text.
 * @returns the pattern.
 * @example
 * phrase("a b").test("a\nb"); // true
 */
function phrase(text) {
  return new RegExp(text.replaceAll(/[.*+?^${}()|[\]\\]/g, "\\$&").replaceAll(/ +/g, "\\s+"));
}

/**
 * An anchor as an error message prints it whole: a phrase as a JSON string (a line break shows as `\n`), a pattern
 * as its source.
 * @param from - the phrase or the pattern.
 * @returns its one-line text.
 * @example
 * anchorText("a\nb"); // '"a\\nb"'
 */
const anchorText = (from) => (typeof from === "string" ? JSON.stringify(from) : String(from));

/**
 * The text with each `[from, to]` replaced once, in order. A string `from` is a phrase (see `phrase`).
 * @param path - the path of the file the text comes from (the root file, or the overlay a profile derives from), for
 *               the message.
 * @param text - the text to edit.
 * @param edits - the replacements.
 * @returns the edited text.
 * @throws Error naming the anchor that is missing, so a reshaped root file fails here instead of shipping its
 *         root text.
 */
function edit(path, text, edits) {
  let out = text;
  for (const [from, to] of edits) {
    const pattern = typeof from === "string" ? phrase(from) : from;
    if (!pattern.test(out))
      throw new Error(
        `${path}: the file changed shape and has no ${anchorText(from)}; teach ` +
          `.github/scripts/starter-overlays.mjs the new shape`,
      );
    out = out.replace(pattern, () => to);
  }
  return out;
}

/**
 * Refuses a derived file that still names one of the pieces.
 * @param path - the path of the file the text was derived from, for the message.
 * @param text - the derived text.
 * @param pieces - what the file must not name.
 * @returns the text.
 * @throws Error naming the pieces left.
 */
function refuse(path, text, pieces) {
  const left = pieces.filter((piece) => text.includes(piece));
  if (left.length > 0)
    throw new Error(
      `${path}: the file changed shape and its derived copy still holds ${left.join(", ")}; teach ` +
        `.github/scripts/starter-overlays.mjs the new shape`,
    );
  return text;
}

/**
 * A Markdown table as oxfmt lays it out: each column as wide as its widest cell, the rule row of dashes.
 * @param rows - the header row, then the body rows, each a list of cells.
 * @returns the table, one line per row, with a final newline.
 * @example
 * table([["a", "b"], ["xy", "z"]]); // "| a   | b   |\n| --- | --- |\n| xy  | z   |\n"
 */
function table(rows) {
  const widths = rows[0].map((_, at) => Math.max(3, ...rows.map((row) => row[at].length)));
  const line = (cells) => `| ${cells.map((cell, at) => cell.padEnd(widths[at])).join(" | ")} |`;
  const rule = `| ${widths.map((width) => "-".repeat(width)).join(" | ")} |`;
  return `${[line(rows[0]), rule, ...rows.slice(1).map(line)].join("\n")}\n`;
}

/** A Markdown block that is prose: no line opens a heading, list, quote, table, fence, comment or HTML. */
const isProse = (block) =>
  block.split("\n").every((line) => line !== "" && !/^(?:\s|#|>|\||```|<|[*-] |\d+\. )/.test(line));

/** A Markdown block that is a flat bullet list: each item a `- ` line and its two-space continuation lines. */
const isList = (block) =>
  block.startsWith("- ") &&
  block.split("\n").every((line) => /^(?:- | {2}(?![\s-])|$)/.test(line) && !line.includes("```"));

/**
 * The words filled to oxfmt's width (100), an inline code span never broken.
 * @param text - the words, however wrapped.
 * @param first - what the first line opens with.
 * @param rest - what each later line opens with.
 * @returns the filled lines.
 */
function fill(text, first = "", rest = "") {
  const lines = [];
  for (const word of text.match(/(?:`[^`]*`|[^\s`])+/g) ?? []) {
    const last = lines.length - 1;
    if (last >= 0 && lines[last].length + 1 + word.length <= 100) lines[last] += ` ${word}`;
    else lines.push(`${last < 0 ? first : rest}${word}`);
  }
  return lines.join("\n");
}

/** A Markdown list block's items, each from its `- ` line to the next. */
const items = (block) => block.split(/\n(?=- )/);

/**
 * The edited Markdown with each prose paragraph, and each item of a flat bullet list, that the edit changed filled
 * again to oxfmt's width (100), an inline code span never broken. For a file the formatter skips (the root AGENTS.md
 * is one `prettier-ignore` block), so an edited paragraph reads as the rest do.
 * @param before - the text before the edit.
 * @param after - the edited text.
 * @returns the edited text, its changed paragraphs and list items refilled.
 */
function refill(before, after) {
  const blocks = before.split("\n\n");
  const kept = new Set(blocks);
  const keptItems = new Set(blocks.filter(isList).flatMap(items));
  return after
    .split("\n\n")
    .map((block) => {
      if (kept.has(block)) return block;
      if (isProse(block)) return fill(block);
      if (!isList(block)) return block;
      return items(block)
        .map((item) => (keptItems.has(item) ? item : fill(item.slice(2), "- ", "  ")))
        .join("\n");
    })
    .join("\n\n");
}

/** What only this repository has, which no file a profile derives may name. */
const TEMPLATE_PIECES = [
  "stackra.starter.yaml",
  "starter/minimal",
  "starter-overlays",
  "pack-starter",
  "example-drift",
  "example drift",
  "drift check",
  "starter-create-smoke",
  "catalog-latest",
  "stackra-catalog",
];

/**
 * The package.json description of a minimal or internal app: one service (the minimal app's console is a surface on a
 * line, not a member, so the description does not change with it).
 */
const APP_DESCRIPTION = "A Stackra app: one pnpm and Turborepo workspace with one service.";

/** Whether a record has a key that `test` matches. */
const has = (record, test) => Object.keys(record ?? {}).some((name) => test.test(name));

/**
 * package.json for an `internal` or `full` app: the app's own description, `stackra validate` without the
 * template's drift check, and no layout allowance for the starter manifest or its overlays, so none at all (no
 * profile has an `apps/` folder, which is the one the layout check refuses unless allowed). An internal app has no
 * licence and no changesets (see INTERNAL_LEFT_OUT), so it is `UNLICENSED` and has no changeset script or
 * dependency.
 * @param source - the root package.json.
 * @param profile - `internal` or `full`.
 * @returns the profile's package.json.
 */
function productPackageJson(source, profile) {
  const value = JSON.parse(source);
  const internal = profile === "internal";
  anchored("package.json", [
    ...("description" in value ? [] : ["description"]),
    ...(value.scripts?.validate?.includes(DRIFT_STEP) ? [] : ["the validate script's drift step"]),
    ...layoutKeys(value.stackra?.layout?.allow),
    ...(internal && !("license" in value) ? ["license"] : []),
    ...(internal && !has(value.scripts, /^changeset(:|$)/) ? ["a changeset script"] : []),
    ...(internal && !has(value.devDependencies, /^@changesets\//)
      ? ["a @changesets/ package"]
      : []),
  ]);
  value.description =
    profile === "full"
      ? "A Stackra product repository in the programming model v3.1: one pnpm and Turborepo workspace with one " +
        "example service and one example package (both written by `stackra new`) and the core " +
        "@stackra/*-config presets from catalog:stackra."
      : APP_DESCRIPTION;
  value.scripts.validate = value.scripts.validate.replace(DRIFT_STEP, "");
  const layout = value.stackra.layout;
  delete layout.allow["stackra.starter.yaml"];
  delete layout.allow.starter;
  if (Object.keys(layout.allow).length === 0) delete layout.allow;
  if (Object.keys(layout).length === 0) delete value.stackra.layout;
  if (internal) {
    value.license = "UNLICENSED";
    for (const name of Object.keys(value.scripts ?? {}))
      if (/^changeset(:|$)/.test(name)) Reflect.deleteProperty(value.scripts, name);
    for (const name of Object.keys(value.devDependencies ?? {}))
      if (name.startsWith("@changesets/")) Reflect.deleteProperty(value.devDependencies, name);
  }
  return refuse("package.json", `${JSON.stringify(value, null, 2)}\n`, [
    ...TEMPLATE_PIECES,
    "starter",
    ...(profile === "internal" ? ["changeset", '"MIT"'] : []),
  ]);
}

/** The root front pages' architecture row for the starter's own files. */
const STARTER_ROW = /^\| `stackra\.starter\.yaml`, `starter\/` .*\n/m;

/** The root front pages' subsection on the starter profiles, which only this repository has. */
const STARTER_PROFILES = /^### Starter profiles\n[\s\S]*?\n(?=> \*\*The path says)/m;

/**
 * The relative targets of a front page's HTML attributes: each `src`, `href` and `srcset` candidate (its width or
 * density descriptor dropped) that is not a URL, a mail link or an anchor. The tests hold each to a file the page's
 * tree has, since an HTML `<img src>` to a missing file renders as a broken image and no Markdown check sees it.
 * @param markdown - the page.
 * @returns the paths, without a `#fragment` or a `./` prefix.
 * @example
 * htmlTargets('<img src="./a.png" /><a href="https://x.y">x</a>'); // ["a.png"]
 */
function htmlTargets(markdown) {
  const targets = [];
  for (const [, attribute, value] of markdown.matchAll(/\b(src|href|srcset)="([^"]+)"/g)) {
    const candidates =
      attribute === "srcset"
        ? value.split(",").map((part) => part.trim().split(/\s+/)[0])
        : [value];
    for (const candidate of candidates)
      if (!/^(?:[a-z]+:|#|\/\/)/i.test(candidate))
        targets.push(candidate.replace(/#.*$/, "").replace(/^\.\//, ""));
  }
  return targets;
}

/**
 * The root README's `## ` sections a full app keeps, in this order. The root page is read section by section, not
 * by one pattern over its opening, so its banner, title, tagline, badge row and introduction (the template's own
 * front matter, everything before the first `## `) can change shape without touching this derivation.
 */
const FULL_SECTIONS = [
  "What it is",
  "Status",
  "What you get",
  "Development",
  "Docs",
  "Release and changelog",
  "Security",
  "Licence",
];

/** The root README's sections a full app drops: how to create an app from this template (the app is created). */
const TEMPLATE_SECTIONS = ["Quick start"];

/**
 * The root README's `## ` sections by title. Every section is either kept by a full app (FULL_SECTIONS) or dropped
 * (TEMPLATE_SECTIONS), so a new root section is a choice made here, never copied into an app by accident.
 * @param source - the root README.md.
 * @returns each section's text, its heading line included, by title.
 * @throws Error naming a section that is missing, or one neither list names.
 */
function readmeSections(source) {
  const [, ...blocks] = source.split(/^(?=## )/m);
  const sections = new Map(blocks.map((block) => [/^## (.*)\n/.exec(block)[1], block]));
  anchored(
    "README.md",
    [...FULL_SECTIONS, ...TEMPLATE_SECTIONS]
      .filter((title) => !sections.has(title))
      .map((title) => `section "## ${title}"`),
  );
  const unknown = [...sections.keys()].filter(
    (title) => !FULL_SECTIONS.includes(title) && !TEMPLATE_SECTIONS.includes(title),
  );
  if (unknown.length > 0)
    throw new Error(
      `README.md: the root file has a section the full profile neither keeps nor drops: ${unknown.join(", ")}; ` +
        "teach .github/scripts/starter-overlays.mjs (FULL_SECTIONS or TEMPLATE_SECTIONS)",
    );
  return sections;
}

/**
 * What a full app's README opens with, in place of the template's front matter: its own file-contract header, its
 * title (`create` renames `acme-platform` to the app's name) and one sentence on what the repository is.
 */
const FULL_README_HEAD = [
  "<!--",
  "Stackra file contract:",
  "Purpose: the front page of a product repository made by `stackra create --profile full`: what it is, how to " +
    "work on it, and its docs, release, security and licence.",
  "Boundary: orientation only; the rules are AGENTS.md, the guide is docs/template-guide.md and the framework is " +
    "the Stackra docs.",
  "Runtime: none (documentation)",
  "Governing contract: Stackra ADR 0515 (the starter's full profile); ADR 0441 (the product shape)",
  "-->",
  "",
  "# acme-platform",
  "",
  "A Stackra product repository made by `stackra create --profile full`: services and packages, whose web and " +
    "mobile surfaces Runway builds from the root `runway.yaml`.",
  "",
  "",
].join("\n");

/**
 * The "Built with Stackra" block of a created app's README, from its start marker to its end marker: the unmodified
 * Stackra banner (BRAND_MARKS) in the template front page's light and dark `<picture>` markup, a row of static badges
 * (built with Stackra and the versions the app pins), a short introduction to Stackra with the docs link, and one
 * line telling the app's owner the block may go. It sits under the app's own title, so the page still reads as the
 * app's.
 */
const BUILT_WITH_STACKRA =
  /^<!-- Built with Stackra: start[\s\S]*?<!-- Built with Stackra: end -->\n/m;

/** The badge-row line of the block that states the TypeScript major; the licence badge follows it. */
const TYPESCRIPT_BADGE = /^ *<a href="pnpm-workspace\.yaml"><img alt="TypeScript [^\n]*\n/m;

/**
 * The Built with Stackra block as a profile's README shows it: the minimal README's own block (the one hand-written
 * source, whose versions the README badge test holds to their pins), plus a licence badge when the profile is
 * licensed. A badge never states a licence the app does not have: `minimal` and `internal` are `UNLICENSED`.
 * @param minimal - the minimal app's README.md (starter/minimal/README.md).
 * @param licence - the profile's package.json `license`.
 * @returns the block, its end marker's newline included.
 * @throws Error when the minimal README has no block or no TypeScript badge to place the licence after.
 * @example
 * builtWithStackra(read("starter/minimal/README.md"), "MIT"); // the block with a "licence MIT" badge
 */
function builtWithStackra(minimal, licence) {
  const block = BUILT_WITH_STACKRA.exec(minimal)?.[0];
  anchored(MINIMAL_README, block === undefined ? ["Built with Stackra block"] : []);
  if (licence === undefined || licence === "UNLICENSED") return block;
  anchored(MINIMAL_README, TYPESCRIPT_BADGE.test(block) ? [] : ["TypeScript badge"]);
  const badge =
    `  <a href="LICENSE"><img alt="Licence ${licence}" ` +
    `src="https://img.shields.io/badge/licence-${encodeURIComponent(licence).replaceAll("-", "--")}-647282" /></a>\n`;
  return block.replace(TYPESCRIPT_BADGE, (line) => `${line}${badge}`);
}

/**
 * README.md for a full app: its own head (FULL_README_HEAD) and the Built with Stackra block (`builtWithStackra`, with
 * the MIT licence badge) in place of the template's banner, title, tagline, badges and introduction, then the root
 * sections a full app keeps (FULL_SECTIONS; the "Quick start" on creating an app is
 * dropped), without the starter profiles and their files. An app's page
 * points at nothing of the template's repository (its releases link goes; the security link is the relative
 * SECURITY.md the app ships), credits no author (the template's footer goes) and asks for no Linear `STA-` key
 * (Figentra's own process).
 * @param source - the root README.md.
 * @param read - returns a file's text by path from the repository root (the minimal README, the root package.json).
 * @returns the full app's README.md.
 */
function fullReadme(source, read) {
  const sections = readmeSections(source);
  const body = FULL_SECTIONS.map((title) => sections.get(title)).join("");
  // The same strip as a minimal app's, with the licence a full app has (the root package.json's, MIT).
  const strip = builtWithStackra(read(MINIMAL_README), JSON.parse(read("package.json")).license);
  const text = edit("README.md", `${FULL_README_HEAD}${strip}\n${body}`, [
    // The app is made from the lean starter; it is not the starter itself.
    [
      "This repository is the **lean starter** for a product repository",
      "This repository is a product repository made from the Stackra lean starter",
    ],
    [
      "**In progress**: the lean starter; `catalog:stackra` pins its `@stackra/*` version.",
      "**In progress**: this product; `catalog:stackra` pins its `@stackra/*` version.",
    ],
    ["To make an app from it your own,", "To make this repository your own,"],
    // The root's Development section is about working on the template; in the app it is the app's quick start.
    [
      "To work on the template itself, clone this repository, then run:",
      "In this repository, or a fresh clone of it, run:",
    ],
    // An app's page never points at the template's repository: its releases are the app's own.
    [
      /The notes are in \[Releases\]\[releases\] and in each package's `CHANGELOG\.md`\.\n\n\[releases\]: \S+\n/,
      "The notes are in each package's `CHANGELOG.md` and in this repository's GitHub releases.\n",
    ],
    // The template's footer credits Figentra as its maker; an app names no author on its front page.
    [/\n---\n\n<p align="center"><sub>Stackra template is made by [^\n]*<\/p>\n$/, ""],
    [STARTER_ROW, ""],
    [STARTER_PROFILES, ""],
    // Linear `STA-` keys are Figentra's own process for this template; an app's branches follow its owner's tracker.
    [/Every branch and pull request carries a Linear `STA-` key\.\n\n/, ""],
    // The app's `validate` script has no drift step (productPackageJson), so its command row stops before it.
    [
      ", then that the examples still match `stackra new` (`.github/scripts/example-drift.mjs`); CI runs it",
      "; CI runs it",
    ],
  ]);
  return refuse("README.md", text, [
    ...TEMPLATE_PIECES,
    "apps/console",
    "starter/",
    "Use this template",
    "Stackra template",
    "the template itself",
    // Not "badge": the Built with Stackra block has badges. What the ban guarded, the template's own badge row
    // (its CI and releases), is the template's repository, refused below.
    // The template's repository (its releases, security policy, CI) and an author credit.
    "stackra-template",
    "is made by",
    // Figentra's own issue keys.
    "Linear `STA-`",
  ]);
}

/** The root AGENTS.md's Commands entry for `pnpm validate`, which names the example drift check. */
const VALIDATE_DRIFT_EDIT = ["`pnpm validate` (with the example drift check)", "`pnpm validate`"];

/** The root AGENTS.md's sentences on the example drift check, which a created app does not have. */
const DRIFT_EDITS = [
  [
    "; never hand-edit it into shape. `pnpm validate` runs `.github/scripts/example-drift.mjs`, which reruns " +
      "`stackra new ... --over` for it and fails on a missing file or an authored difference.",
    ".",
  ],
  ["the mobile app; the drift check skips it.", "the mobile app."],
  [" (the check skips a deleted one)", ""],
  [" and drop that example's entry from the script", ""],
  VALIDATE_DRIFT_EDIT,
];

/**
 * The root AGENTS.md's sentence on how `stackra new` names a member. `create` renames the examples to the app's
 * scope (`@figentra/acme-` to `{scope}/`), but `stackra new` without `--scope` still names a new member
 * `@figentra/<product>-<name>`, so an app's copy says to pass the examples' scope. It names no scope itself: the
 * rename turns `acme` into the product key, which drops a name's hyphens, while the scope keeps them.
 */
const NEW_SCOPE_EDIT = [
  "(`stackra new`, which names the member after the product key)",
  "(`stackra new`, which names the member after the product key unless `--scope` names an npm scope: pass the " +
    "examples' one)",
];

/** The root AGENTS.md's clause on the starter profiles, which have no app member either: a full app has none. */
const PROFILES_CLAUSE = ", and no starter profile has one either (owner's decision, 2026-12-04)";

/**
 * AGENTS.md for a full app: the root file without the starter profiles and their files, and the example drift
 * check.
 * @param source - the root AGENTS.md.
 * @returns the full app's AGENTS.md.
 */
function fullAgents(source) {
  const text = edit("AGENTS.md", source, [
    [STARTER_ROW, ""],
    [STARTER_PROFILES, ""],
    ...DRIFT_EDITS,
    [PROFILES_CLAUSE, ""],
    // The example service is no longer only what `stackra new` writes: it carries the `notes` module.
    [
      "The service is exactly what `stackra new` writes for the product key in `runway.yaml` " +
        "(`product.key: acme`).",
      "The example service started as what `stackra new` writes for the product key in `runway.yaml` " +
        "(`product.key: acme`) and now carries the `notes` module.",
    ],
    [
      "create the product's own members with `stackra new` and",
      "create the product's own members with `stackra new --scope <the examples' npm scope>` and",
    ],
    NEW_SCOPE_EDIT,
  ]);
  return refuse("AGENTS.md", refill(source, text), [...TEMPLATE_PIECES, "starter/"]);
}

/** The opening of the internal app's AGENTS.md, after its title. */
const INTERNAL_INTRO = [
  "This app is a Stackra app with Figentra's own setup, in the programming model v3.1: one service",
  "(`services/example`) and no web console yet. The example service holds two modules: `notes`,",
  "a tenant-owned resource (create, get, list, update, delete) with its row-level policy, permissions, a",
  "required idempotency key on create and its isolation tests, the golden path to copy; and `compliance`,",
  "the legal hold, subject hold and subject salt drivers its privacy wiring needs. The tool presets",
  "are the core `@stackra/*-config` packages, from `catalog:stackra`. The product key is in `runway.yaml`",
  "(`product.key: acme`). Nothing generated is committed: `.stackra/` is gitignored and `stackra gen`",
  "writes it. The project's guides are in `docs/`: [docs/programming-model.md](docs/programming-model.md)",
  "(how a feature is written, one file kind per folder) and [docs/testing.md](docs/testing.md) (the test",
  "helpers and where each comes from).",
  "",
].join("\n");

/** The internal app's architecture table: no example package, no starter files. */
const INTERNAL_TABLE = table([
  ["Path", "What it holds"],
  ["`services/example`", "the example service, with the `notes` module"],
  ["`assets/`", "brand and lang sources (ADR 0441)"],
  // The two project guides INTERNAL_GUIDES ships (STA-3476); the template guide stays the template's own.
  ["`docs/`", "the project's guides: the programming model and the test helpers"],
  [
    "`runway.yaml`, `stackra.lock.yaml`",
    "product key, infrastructure and topology; pinned external producer manifests",
  ],
  ["`.agents/`", "the coding agents' rules and skills (the rules index below names each rule)"],
]);

/** The internal app's paragraph on this repository, in place of the template's lean-starter one. */
const INTERNAL_REPOSITORY = [
  "An app made by `stackra create --profile internal`: one service (`services/example`) and no web console",
  "yet. The example service started as what `stackra new` writes and now carries the `notes` module.",
  "To start real work, create the app's own members with `stackra new --scope <the example's npm scope>` and delete the example,",
  "or write the first module under `services/example/src/modules/<key>/`. The tool presets are the core",
  "`@stackra/*-config` packages from `catalog:stackra`; there is no `packages/tooling`.",
  "",
].join("\n");

/**
 * The internal app's paragraph on its shape, in place of the template's one on the product shape: the app has no
 * package, no app member, no `surfaces:` or `mobile:` block and no mobile, store or landing assets
 * (stackra.starter.yaml), so no web console until Stackra serves one from a published shell.
 */
const INTERNAL_SHAPE = [
  "This app has no package, no app member, no `surfaces:` or `mobile:` block in `runway.yaml` and no",
  "mobile, store or landing assets, so it has no web console yet: Stackra will serve the console from a",
  "published shell in a later version (owner's decision, 2026-12-04). `assets/` holds only the brand and",
  "lang sources. A Stackra product ships packages",
  "rather than app members (ADR 0441 decisions 2 and 3): its web surfaces and mobile apps are entries under",
  "`surfaces:` and `mobile:` in the root `runway.yaml`, each naming an OS shell or template line and the",
  "packages it loads, and Runway builds them. Never add `apps/web` or `apps/mobile`: a new screen is a",
  "route, block or component in a package's `react/` or `native/` entry once the app has a package. The code below is illustrative: the paths it names (`orders`, `commerce`, an app's",
  "`src/`) show where a file goes in a shell or a package, not files in this repository.",
  "",
].join("\n");

/**
 * AGENTS.md for an internal app: the root file's rules and setup, with its own title, opening and architecture
 * table (no example package, template guide or starter files), and without the example drift check, the NOTICE,
 * the changesets or the package release (INTERNAL_LEFT_OUT).
 * @param source - the root AGENTS.md.
 * @returns the internal app's AGENTS.md.
 */
function internalAgents(source) {
  const text = edit("AGENTS.md", source, [
    [
      /^# Stackra template\n\nThe starting workspace for a new Stackra product \(services and packages\)\.\n/m,
      "# acme-platform\n\nA Stackra app: one service with two modules, with Figentra's own setup.\n",
    ],
    [
      /^This repository is the \*\*lean starter\*\*[\s\S]*?\(docs\/template-guide\.md\)\.\n/m,
      INTERNAL_INTRO,
    ],
    [/^\| Path [\s\S]*?\n(?=\n### Starter profiles)/m, INTERNAL_TABLE],
    [STARTER_PROFILES, ""],
    // No template guide, and no NOTICE or licence (INTERNAL_LEFT_OUT); the blank line after it goes too.
    [/^The full annotated tree[\s\S]*?\[NOTICE\]\(NOTICE\)\.\n\n/m, ""],
    [
      /^A lean product starter, not a sample product:[\s\S]*?there is no\s+`packages\/tooling`\.\n/m,
      INTERNAL_REPOSITORY,
    ],
    // INTERNAL_REPOSITORY replaces the paragraph that holds the other drift sentences.
    VALIDATE_DRIFT_EDIT,
    [
      /^The product shape has no app member[\s\S]*?not files in this\s+repository\.\n/m,
      INTERNAL_SHAPE,
    ],
    // No `.changeset/` and no package release (INTERNAL_LEFT_OUT).
    ["(`.claude/launch.json`, `.changeset/config.json`)", "(`.claude/launch.json`)"],
    [
      // The owner, not an agent, merges the version PR and pushes the release tags (agents are denied `git push`
      // and `gh`); an internal app has no changesets, so the whole sentence about them goes with the release.
      "deploy and publish without asking: dispatch a deploy workflow, roll back. The owner merges the changesets " +
        "version PR and pushes its release tags, from their own login.",
      "deploy without asking: dispatch a deploy workflow, roll back.",
    ],
    ["; a package publish waits on the one approval of the `release` environment.", "."],
    NEW_SCOPE_EDIT,
  ]);
  return refuse("AGENTS.md", refill(source, text), [
    ...TEMPLATE_PIECES,
    "starter/",
    "template-guide",
    "packages/application",
    "acme-example",
    "changeset",
    "NOTICE",
    "MIT licence",
    "MIT license",
  ]);
}

/** The minimal app's README.md, which the internal app's derives from. */
const MINIMAL_README = `${OVERLAY_DIR}/README.md`;

/**
 * README.md for an internal app: the minimal app's front page, plus what Figentra's setup adds (the MCP servers,
 * the deploy workflow, the agent setup). It starts from the minimal app's page, not the root one, because an
 * internal app has the minimal app's members and, like it, no licence, template brand images or template guide
 * (INTERNAL_LEFT_OUT): its licence section stays the minimal app's `UNLICENSED` one, and it keeps the minimal app's
 * Built with Stackra block unchanged, since it ships the same banner and notice (BRAND_MARKS).
 * @param source - the minimal app's README.md (starter/minimal/README.md).
 * @returns the internal app's README.md.
 */
function internalReadme(source) {
  const text = edit(MINIMAL_README, source, [
    [
      "Governing contract: Stackra ADR 0515 (the starter's minimal profile; decision 2: the console surface)",
      "Governing contract: Stackra ADR 0515 (the starter's internal profile)",
    ],
    // The minimal app's console is a surface in its runway (STA-3663); the internal runway has none, so its page
    // keeps saying there is no web console yet.
    [
      /^The web console is a surface, not a member:[\s\S]*?(?=`pnpm dev` serves the API)/m,
      "This app has no web console yet: Stackra will serve the console from a published shell in a later " +
        "version. Until then ",
    ],
    [
      "app: one service with two modules.",
      "app: one service with two modules, with Figentra's own setup: code owners, " +
        "the product deploy workflow and the agent setup in `.agents/`.",
    ],
    [
      /^\| `\.mcp\.yaml` .*\n/m,
      "| `.mcp.yaml` | the MCP servers for coding agents; `pnpm install` renders `.mcp.json` |\n",
    ],
    // The minimal app's runway keeps what needs an account, a region or a secret commented out; the internal app's
    // own copy has them active (starter/internal/root-runway.yaml), so its page keeps the row and the sentence that
    // say where each runs.
    [
      /^\| `runway\.yaml` .*\n/m,
      "| `runway.yaml` | the product key, the environments and where each one runs |\n",
    ],
    [
      "`runway.yaml` writes out how this app ships: the four environments (`dev`, `preview`, `staging`, " +
        "`production`) and the main settings, each key marked must have or recommended, with its default. What " +
        "needs an account, a region or a secret is commented out, so the app runs on this machine only until you " +
        "uncomment it. The",
      "`runway.yaml` says where each environment runs. Set your own accounts there, then deploy with " +
        "`pnpm exec stackra deploy` (its `--help` lists the options); the",
    ],
    [
      /^\| `\.github\/workflows\/ci\.yml` .*\n/m,
      "| `.github/workflows/ci.yml` | the Quality Gate, on every pull request and every push to `main` |\n" +
        "| `.github/workflows/deploy.yml` | Figentra's product publish: web surfaces and mobile apps, which this app has none of |\n" +
        "| `.agents/` | the coding agents' rules and skills; `AGENTS.md` indexes the rules |\n",
    ],
    // At the pinned CLI the workflow's two commands are the `--product` build and deploy: they publish only the
    // `surfaces:` and `mobile:` blocks of the root runway, and this app's has neither (starter/internal/root-runway.yaml).
    [
      "Add a deploy workflow under `.github/workflows` once you have chosen one; the Quality Gate needs no secret.",
      "`.github/workflows/deploy.yml` does not deploy this app yet. It runs on each push to `main` (dev and " +
        "staging) and on a manual run approved in the `production` GitHub environment, but its two commands are " +
        "the product build and the product deploy (`--product`). Those publish only the web surfaces and mobile " +
        "apps in the `surfaces:` and `mobile:` blocks of `runway.yaml`, and this app has neither, so the service " +
        "does not ship. What is missing is a step that runs the deploy without `--product` " +
        "(`--env <environment>`): it ships every target `runway.yaml` names for that environment (the service). " +
        "The workflow's header names the secrets it reads.",
    ],
    // An internal app's package.json keeps the `sbom` script the minimal one drops (packageJson), so its command
    // table has the row: run through npm, since `pnpm sbom` is pnpm 12's own command and never runs the script.
    // The empty match just after the `pnpm clean` row (a lookbehind), so the row goes in below it.
    [
      /(?<=^\| `pnpm clean` .*\n)/m,
      "| `npm run sbom` | writes the bill of materials, `sbom.cdx.json`, when asked (`npm`: `pnpm sbom` is " +
        "pnpm's own) |\n",
    ],
  ]);
  // "](NOTICE)" is a link to the root NOTICE, which an internal app does not have; the block's
  // `.github/assets/NOTICE` is the marks' own notice, which it ships.
  return refuse(MINIMAL_README, text, [
    "release.yml",
    "Changesets",
    "](NOTICE)",
    "MIT licence",
    "MIT license",
  ]);
}

/**
 * .github/workflows/README.md for an `internal` or `full` app: the workflows it has, without the starter's smoke
 * test, the catalog bump and the example drift check (TEMPLATE_TOOLING). `internal` has no release workflow
 * (INTERNAL_LEFT_OUT), so its copy also drops the release row, the remote cache the release job reads and the
 * release runbook.
 * @param source - the root .github/workflows/README.md.
 * @param profile - `internal` or `full`.
 * @returns the profile's copy.
 */
function workflowsReadme(source, profile) {
  const internal = profile === "internal";
  const text = edit(".github/workflows/README.md", source, [
    [
      "the test-tier check, the registry probe, the catalog bump and the example drift check).",
      "the test-tier check and the registry probe).",
    ],
    [
      "stackra-15 (the example drift check), ADR 0013 and STA-2884 (the catalog follows the registry's latest; " +
        "the probe fails closed)",
      internal
        ? "STA-2884 (the probe fails closed)"
        : "ADR 0013\n                    (release) and STA-2884 (the probe fails closed)",
    ],
    [/^\| `starter-create-smoke\.yml` .*\n/m, ""],
    [/^\| `catalog-latest\.yml` .*\n/m, ""],
    [/^`node \.github\/scripts\/example-drift\.mjs`[\s\S]*?\n\n/m, ""],
    ...(internal
      ? [
          [/^\| `release\.yml` .*\n/m, ""],
          [/^- Turborepo remote cache [\s\S]*?\n(?=- )/m, ""],
          // An internal app publishes no package, so the OIDC rule names only the secret store's login.
          [
            "(npm trusted publishing; your secret store's OIDC login)",
            "(your secret store's OIDC login)",
          ],
          [
            "Runbooks: [CI](https://docs.stackra.figentra.com/runbooks/ci) and " +
              "[release](https://docs.stackra.figentra.com/runbooks/release).",
            "Runbook: [CI](https://docs.stackra.figentra.com/runbooks/ci).",
          ],
        ]
      : []),
  ]);
  return refuse(
    ".github/workflows/README.md",
    text,
    internal
      ? [...TEMPLATE_PIECES, "release.yml", "Changesets", "trusted publishing"]
      : TEMPLATE_PIECES,
  );
}

/**
 * CONTRIBUTING.md for an internal app: the root's, with its `docs/` link pointing at the programming model guide (an
 * internal app ships INTERNAL_GUIDES, not the template guide) and without the changeset step (no `.changeset/`,
 * INTERNAL_LEFT_OUT), the later steps numbered again.
 * @param source - the root CONTRIBUTING.md.
 * @returns the internal app's CONTRIBUTING.md.
 */
function internalContributing(source) {
  const text = edit("CONTRIBUTING.md", source, [
    [
      "the project's guides are in [`docs/`](docs/template-guide.md) and the framework's in the",
      "the project's guides are in [`docs/`](docs/programming-model.md) and the framework's in the",
    ],
    [/^4\. When a published package changes, add a changeset[\s\S]*?\n(?=5\. )/m, ""],
    [/^5\. /m, "4. "],
    [/^6\. /m, "5. "],
    [/^7\. /m, "6. "],
  ]);
  return refuse("CONTRIBUTING.md", text, ["template-guide", "changeset"]);
}

/** The pull request template of an internal app: no changeset to add (INTERNAL_LEFT_OUT). */
function internalPullRequestTemplate(source) {
  const text = edit(".github/pull_request_template.md", source, [
    [/^- \[ \] A changeset \(`pnpm changeset`\) when a published package changes\n/m, ""],
  ]);
  return refuse(".github/pull_request_template.md", text, ["changeset"]);
}

/**
 * .gitattributes for a minimal or internal app: no union merge of changelogs, which only Changesets appends to and
 * neither app has changesets (ON_DEMAND, INTERNAL_LEFT_OUT).
 */
function gitattributes(source) {
  const text = edit(".gitattributes", source, [
    [/^# Changesets appends to changelogs;.*\n\*\*\/CHANGELOG\.md merge=union\n/m, ""],
  ]);
  return refuse(".gitattributes", text, ["Changesets", "CHANGELOG"]);
}

/** The Quality Gate of an `internal` or `full` app: the root's, without the template's example drift check. */
function productCiWorkflow(source) {
  const text = edit(".github/workflows/ci.yml", source, [
    [
      "# `stackra validate` (the root and member runways, the structure), then the example drift check.",
      "# `stackra validate`: the root and member runways and the structure.",
    ],
  ]);
  return refuse(".github/workflows/ci.yml", text, TEMPLATE_PIECES);
}

/**
 * The release workflow of an `internal` or `full` app: the root's without the `starter` job, which packs and
 * publishes this template as @stackra/starter, and without the header's sentences on it.
 * @param source - the root .github/workflows/release.yml.
 * @returns the app's release workflow.
 */
function productRelease(source) {
  const text = edit(".github/workflows/release.yml", source, [
    [
      "it also publishes the\n#          template itself as @stackra/starter (the `starter` job) when the pinned " +
        "`@stackra/*`\n#          version has none yet, and packs or publishes each service's contract",
      "it also packs or publishes\n#          each service's contract",
    ],
    [" The `starter` job needs no lockfile: it packs with Node built-ins.", ""],
    [", Stackra ADR 0515 (decision 3: the starter). Runbook:", ". Runbook:"],
    [
      /^ {2}# @stackra\/starter, the package `stackra create` fetches[\s\S]*?\n\n(?= {2}# Stackra ADR 0511)/m,
      "",
    ],
  ]);
  return refuse(".github/workflows/release.yml", text, [
    ...TEMPLATE_PIECES,
    "@stackra/starter",
    "`starter`",
    "starter:",
  ]);
}

/**
 * Each derived overlay: the profile it belongs to (`minimal` when unnamed), its target path, the file it comes from
 * (`from`, the root file at the target path when unnamed) and its transform. `json` overlays are compared parsed,
 * `markdown` ones with their layout dropped (see `sameOverlay`), the rest byte for byte. A `guarded` minimal overlay
 * keeps guard lists that name Figentra's tools, so its transform runs the Figentra token check on the rest itself. A
 * `withReader` transform gets the file reader as its second argument, to read files besides its source.
 */
const DERIVED = [
  { path: "package.json", derive: packageJson, json: true },
  { path: "pnpm-workspace.yaml", derive: pnpmWorkspace },
  { path: "mise.toml", derive: miseToml },
  { path: ".mcp.yaml", derive: mcpYaml },
  // Its ask and deny guards name Figentra's tools on purpose: claudeSettings checks the rest of the file itself.
  { path: ".claude/settings.json", derive: claudeSettings, json: true, guarded: true },
  { path: "lefthook.yml", derive: lefthook },
  { path: ".github/workflows/ci.yml", derive: ciWorkflow },
  { path: "CLAUDE.md", derive: claudeMd },
  { path: ".oxfmtrc.jsonc", derive: oxfmtConfig },
  { path: ".oxlintrc.jsonc", derive: agentConfig(".oxlintrc.jsonc") },
  // Every profile's cspell.config.yaml comes from spellingOverlays, which reads the profile's other files.
  { path: ".claude/launch.json", derive: launchJson, json: true },
  { path: ".vscode/tasks.json", derive: vscodeTasks },
  { path: ".vscode/settings.json", derive: vscodeSettings },
  { path: ".vscode/extensions.json", derive: vscodeExtensions },
  { path: ".gitattributes", derive: gitattributes },
  {
    profile: "internal",
    path: "package.json",
    derive: (source) => productPackageJson(source, "internal"),
    json: true,
  },
  {
    profile: "internal",
    path: "README.md",
    from: MINIMAL_README,
    derive: internalReadme,
    markdown: true,
  },
  // The root AGENTS.md is one `prettier-ignore` block, so its copies are compared byte for byte (see `refill`).
  { profile: "internal", path: "AGENTS.md", derive: internalAgents },
  {
    profile: "internal",
    path: ".github/workflows/README.md",
    derive: (source) => workflowsReadme(source, "internal"),
    markdown: true,
  },
  { profile: "internal", path: ".github/workflows/ci.yml", derive: productCiWorkflow },
  { profile: "internal", path: "CONTRIBUTING.md", derive: internalContributing, markdown: true },
  {
    profile: "internal",
    path: ".github/pull_request_template.md",
    derive: internalPullRequestTemplate,
    markdown: true,
  },
  { profile: "internal", path: ".gitattributes", derive: gitattributes },
  // No surface in the internal runway, so no dev server: its own copies, not the minimal app's (STA-3663).
  {
    profile: "internal",
    path: ".claude/launch.json",
    derive: (source) => launchJson(source, DEV_SERVERS.internal),
    json: true,
  },
  {
    profile: "internal",
    path: ".vscode/tasks.json",
    derive: (source) => vscodeTasks(source, DEV_SERVERS.internal),
  },
  {
    profile: "internal",
    path: ".oxfmtrc.jsonc",
    derive: (source) => oxfmtConfig(source, { agents: true }),
  },
  {
    profile: "full",
    path: "package.json",
    derive: (source) => productPackageJson(source, "full"),
    json: true,
  },
  { profile: "full", path: "README.md", derive: fullReadme, markdown: true, withReader: true },
  { profile: "full", path: "AGENTS.md", derive: fullAgents },
  {
    profile: "full",
    path: ".github/workflows/README.md",
    derive: (source) => workflowsReadme(source, "full"),
    markdown: true,
  },
  { profile: "full", path: ".github/workflows/ci.yml", derive: productCiWorkflow },
  { profile: "full", path: ".github/workflows/release.yml", derive: productRelease },
  {
    profile: "full",
    path: ".oxfmtrc.jsonc",
    derive: (source) => oxfmtConfig(source, { agents: true, packages: true }),
  },
  {
    profile: "full",
    path: ".claude/launch.json",
    derive: (source) => launchJson(source, DEV_SERVERS.full),
    json: true,
  },
  {
    profile: "full",
    path: ".vscode/tasks.json",
    derive: (source) => vscodeTasks(source, DEV_SERVERS.full),
  },
];

/**
 * The derived overlays of a template checkout.
 * @param read - returns a file's text by path from the repository root.
 * @returns each overlay's profile, target path, source path (under `starter/<profile>/`), text, and whether it is
 *          JSON or Markdown. Only the minimal profile's overlays are held to FIGENTRA_TOKENS (the opt-in profiles
 *          keep Figentra's setup), and a `guarded` one only outside its guard lists, which its transform checks.
 * @example
 * deriveOverlays((path) => readFileSync(path, "utf8"))[0].source; // "starter/minimal/package.json"
 */
function deriveOverlays(read) {
  return DERIVED.map(
    ({
      profile = "minimal",
      path,
      from = path,
      derive,
      json = false,
      markdown = false,
      guarded = false,
      withReader = false,
    }) => {
      // A `withReader` transform also reads other files (the full README takes the minimal README's Built with
      // Stackra block and the root package.json's licence); the rest take a second argument of their own.
      const text = withReader ? derive(read(from), read) : derive(read(from));
      return {
        profile,
        path,
        source: overlaySource(`starter/${profile}`, path),
        text: profile === "minimal" && !guarded ? clean(path, text) : text,
        json,
        markdown,
      };
    },
  );
}

/**
 * The text without its layout: whitespace runs as one space and table rule dashes as three, so a Markdown overlay
 * equals its derived text whatever oxfmt's wrapping and column widths.
 */
const withoutLayout = (text) => text.replaceAll(/-{3,}/g, "---").replaceAll(/\s+/g, " ").trim();

/**
 * Whether a committed overlay equals its derived text: JSON compared parsed and Markdown without its layout (oxfmt
 * owns both layouts, and the repository's format check holds them), the rest byte for byte.
 * @param committed - the overlay's text on disk, or undefined when it is missing.
 * @param overlay - the derived overlay.
 * @returns true when they match.
 */
function sameOverlay(committed, overlay) {
  if (committed === undefined) return false;
  if (overlay.markdown) return withoutLayout(committed) === withoutLayout(overlay.text);
  if (!overlay.json) return committed === overlay.text;
  try {
    return isDeepStrictEqual(JSON.parse(committed), JSON.parse(overlay.text));
  } catch {
    return false;
  }
}

/*
 * Each profile's spelling word list (cspell.config.yaml). The root list is grouped under comment headings; this
 * part writes, for every profile, a list that holds the root's Stackra vocabulary whole (words an app meets as soon
 * as it grows, used or not), the app's name (which `stackra create` renames), and of every other root group only the
 * words the profile's own checked files use, merged into one sorted group. Words that cspell accepts only in some
 * files (the root's `overrides`) keep their file globs, with only the words those files of the profile use.
 */

/** The spelling config, at the root of the template and of every app. */
const SPELLING_CONFIG = "cspell.config.yaml";

/**
 * The root list's group headings this part reads, each the first comment line of its group up to the first colon:
 * the Stackra vocabulary (copied whole) and the app's name (copied whole, renamed by `stackra create`). Every other
 * group is filtered to the words the profile uses.
 */
const SPELLING_GROUPS = { vocabulary: "Stackra vocabulary", name: "The app's name" };

/**
 * A fixed app name for the rename list while a profile's word use is measured: the rename turns the template's
 * Figentra package scope into the app's own, so a word only that scope holds is not counted as the app's.
 */
const SPELLING_SAMPLE_NAME = "app";

/** The header of an app's word list: it is the app's own file, so it says nothing of where it came from. */
const APP_SPELLING_HEADER = `# yaml-language-server: $schema=https://raw.githubusercontent.com/streetsidesoftware/cspell/v10.4.0/packages/cspell-types/cspell.schema.json
# Stackra file contract:
# Purpose: this app's spelling for code and docs, enforced on staged files by lefthook and on the
#          whole repository by CI, and shown in the editor by Code Spell Checker. British English
#          first (the docs' spelling), US English accepted, plus the app's own words below.
#          The word list has three groups, each sorted without regard to case: the Stackra
#          vocabulary, this app's name, and the words this app's files use. To add a word: first
#          reword if the word is a typo or can be avoided; else add a name or concept of Stackra or
#          of its stack to the Stackra vocabulary, which may hold words the app does not use yet
#          and can be extended, and any other word to this app's words, in order. A word of this
#          app's words that no file uses any more can go. Words only some files need sit under
#          \`overrides\`, known in those files only.
# Boundary: dictionaries, ignores and project words only. A word goes here, never into a user's
#           settings; a file is ignored only when it is generated, vendored or not English.
# Runtime: node
# Governing contract: Stackra ADR 0300 decision 5 (enforced spell checking, British English with
#                     the en fallback), Stackra ADR 0007 (documentation standard)
`;

/** The headings of an app's three groups, in the order its list has them. */
const APP_SPELLING_HEADINGS = {
  vocabulary: [
    "# Stackra vocabulary: Stackra, the stack its apps run on and the framework's concepts, kept",
    "# whether this app uses them yet or not. Extend it with the Stackra words the app meets.",
  ],
  name: [
    "# This app's name: its root package name and its product key, so a hyphenated name (cspell checks",
    "# its parts one by one) is a known word.",
  ],
  words: ["# This app's words: tools, terms and names its own files use."],
};

/** A word list's order: without regard to case, then by code unit. */
const byWord = (a, b) => {
  const [x, y] = [a.toLowerCase(), b.toLowerCase()];
  return x === y ? (a < b ? -1 : a > b ? 1 : 0) : x < y ? -1 : 1;
};

/** A word as a YAML list item: plain when it is letters, digits and hyphens, else double-quoted. */
const wordItem = (indent, word) =>
  `${indent}- ${/^[\w-]+$/.test(word) ? word : JSON.stringify(word)}`;

/** A word group as YAML lines: its heading comments, then its words, at the word list's indent. */
const wordBlock = (heading, words) => [
  ...heading.map((line) => `  ${line}`),
  ...words.map((word) => wordItem("  ", word)),
];

/** A YAML list item's scalar, quoted or plain. */
const itemValue = (line) => {
  const value = line.replace(/^\s*- /, "").trim();
  return /^["']/.test(value) ? value.slice(1, -1) : value;
};

/**
 * Splits a cspell config into its parts: the header (the comment lines before `version:`), the settings (from
 * `version:` up to `words:`), the word groups and the per-file overrides. A group is a run of comment lines (its
 * heading) and the list items under it; its name is its first heading line up to the first colon.
 * @param text - the config's text, written in the shape this repository uses.
 * @returns `{ header, settings, groups: [{ name, heading, words }], overrides: [{ heading, filenames, words }] }`.
 * @throws Error when the config has no `version:` or `words:` line, or a word outside a group.
 * @example
 * spellingParts('version: "0.2"\nwords:\n  # A: b\n  - c\n').groups; // [{ name: "A", heading: ["# A: b"], words: ["c"] }]
 */
function spellingParts(text) {
  const lines = text.replace(/\n$/, "").split("\n");
  const version = lines.indexOf('version: "0.2"');
  const words = lines.indexOf("words:");
  const overridesAt = lines.indexOf("overrides:");
  anchored(SPELLING_CONFIG, [
    ...(version === -1 ? ['`version: "0.2"`'] : []),
    ...(words === -1 ? ["`words:`"] : []),
  ]);
  const end = overridesAt === -1 ? lines.length : overridesAt;
  const groups = [];
  let heading = [];
  for (const line of lines.slice(words + 1, end)) {
    if (/^ {2}#/.test(line)) {
      // A comment after a word starts the next group's heading.
      if (heading.length === 0 || groups.at(-1)?.heading === heading) heading = [];
      heading.push(line.trim());
    } else if (/^ {2}- /.test(line)) {
      if (heading.length === 0)
        throw new Error(`${SPELLING_CONFIG}: ${line.trim()} has no heading`);
      if (groups.at(-1)?.heading !== heading)
        groups.push({ name: heading[0].replace(/^# /, "").split(":")[0], heading, words: [] });
      groups.at(-1).words.push(itemValue(line));
    } else throw new Error(`${SPELLING_CONFIG}: unexpected line in words: ${line}`);
  }
  // Each override: its heading comments, its `filename:` globs and its `words:`, at the indents written here.
  const overrides = [];
  let at = null;
  let list = null;
  for (const line of overridesAt === -1 ? [] : lines.slice(overridesAt + 1)) {
    if (/^ {2}#/.test(line)) {
      if (at === null || at.words.length > 0)
        overrides.push((at = { heading: [], filenames: [], words: [] }));
      at.heading.push(line.trim());
    } else if (/^ {2}- filename:$/.test(line)) list = "filenames";
    else if (/^ {4}words:$/.test(line)) list = "words";
    else if (/^ {6}- /.test(line) && at !== null && list !== null) at[list].push(itemValue(line));
    else throw new Error(`${SPELLING_CONFIG}: unexpected line in overrides: ${line}`);
  }
  return {
    header: lines.slice(0, version).join("\n"),
    settings: lines.slice(version, words).join("\n"),
    groups,
    overrides,
  };
}

/**
 * The text of a spelling config as cspell reads it for words: everything but the list items of its word lists, which
 * declare words and use none.
 * @param text - a cspell config's text.
 * @returns the text without those items.
 */
const spellingConfigText = (text) => {
  const [before, after = ""] = text.split("\nwords:\n");
  return `${before}\n${after.replaceAll(/^ {2,}- .*$/gm, "")}`;
};

/**
 * The text cspell reads for words: without the regions between `cspell:disable` and `cspell:enable` (or the end).
 * @param text - a file's text.
 * @returns the text it checks.
 */
function spellingText(text) {
  let out = "";
  let rest = text;
  for (
    let at = rest.search(/cspell:disable(?!-)/);
    at !== -1;
    at = rest.search(/cspell:disable(?!-)/)
  ) {
    out += rest.slice(0, at);
    const enable = rest.indexOf("cspell:enable", at);
    rest = enable === -1 ? "" : rest.slice(enable);
  }
  return out + rest;
}

/**
 * The words a text uses, lower case, as cspell splits it: each run of letters (apostrophes inside it), and the parts
 * of a camel-case run.
 * @param text - the text.
 * @returns the set of words.
 * @example
 * spellingWords("mikroOrm x"); // Set { "mikroorm", "mikro", "orm", "x" }
 */
function spellingWords(text) {
  const words = new Set();
  for (const [run] of text.matchAll(/\p{L}(?:[\p{L}'’]*\p{L})?/gu)) {
    words.add(run.toLowerCase());
    for (const part of run.split(/(?<=\p{Ll})(?=\p{Lu})|(?<=\p{Lu})(?=\p{Lu}\p{Ll})/u))
      words.add(part.toLowerCase());
  }
  return words;
}

/**
 * Whether a list word is used by a text: a word of letters by the text's words, a word with a hyphen or digit (which
 * cspell checks in parts) by its literal text.
 * @param word - the list word.
 * @param words - the text's words (`spellingWords`).
 * @param text - the text, lower case.
 * @returns true when used.
 */
const usesWord = (word, words, text) =>
  /^[\p{L}'’]+$/u.test(word) ? words.has(word.toLowerCase()) : text.includes(word.toLowerCase());

/**
 * The files the spelling check of a tree reads, with the text it reads in each: those with an extension of the
 * `spell` script's glob that no `ignorePaths` entry matches (an entry without a slash matches at any depth), the
 * regions under `cspell:disable` dropped, and of a spelling config only what declares no word.
 * @param files - target path to its text, for every file of the tree.
 * @param spellScript - the tree's `spell` package.json script.
 * @param settings - the settings part of the tree's spelling config (`spellingParts`).
 * @returns target path to the text checked.
 * @throws Error when the script has no `**\/*.{...}` glob.
 */
function spellingChecked(files, spellScript, settings) {
  const glob = /\*\*\/\*\.\{([^}]+)\}/.exec(spellScript ?? "");
  if (glob === null) throw new Error(`the spell script has no **/*.{...} glob: ${spellScript}`);
  const extensions = glob[1].split(",");
  const ignores = (/^ignorePaths:\n((?: {2}.*\n?)*)/m.exec(settings)?.[1] ?? "")
    .split("\n")
    .filter((line) => /^ {2}- /.test(line))
    .map((line) => itemValue(line))
    .map((path) => (path.replace(/\/$/, "").includes("/") ? path : `**/${path}`));
  const checked = new Map();
  for (const [target, text] of files) {
    if (!extensions.some((extension) => target.endsWith(`.${extension}`))) continue;
    if (matchesAny(target, ignores)) continue;
    const name = target.split("/").at(-1);
    checked.set(target, spellingText(name === SPELLING_CONFIG ? spellingConfigText(text) : text));
  }
  return checked;
}

/**
 * Of a list of words, the ones the texts use, sorted.
 * @param words - the candidate words.
 * @param texts - the checked texts.
 * @returns the words used, in `byWord` order.
 */
function wordsUsed(words, texts) {
  const used = new Set();
  for (const text of texts) {
    const found = spellingWords(text);
    const lower = text.toLowerCase();
    for (const word of words) if (usesWord(word, found, lower)) used.add(word);
  }
  return [...used].toSorted(byWord);
}

/**
 * A profile's spelling config: the root's settings (a minimal app's without the `.agents/` entries it drops, as
 * `agentConfig` does for the other tool configs), the root's Stackra vocabulary and app name whole, the words of the
 * root's other groups that the profile's checked files use, and each root override whose files the profile ships,
 * with the words those files use.
 * @param profile - the profile's name.
 * @param root - the root cspell.config.yaml.
 * @param files - target path to text for every other file the profile writes, as `stackra create` writes it.
 * @returns the profile's cspell.config.yaml.
 * @throws Error when the root list lacks the Stackra vocabulary or the app's name.
 */
function profileSpelling(profile, root, files) {
  const parts = spellingParts(root);
  const group = (name) => parts.groups.find((entry) => entry.name === name);
  anchored(
    SPELLING_CONFIG,
    Object.values(SPELLING_GROUPS)
      .filter((name) => group(name) === undefined)
      .map((name) => `"${name}" group`),
  );
  const settings =
    profile === "minimal" ? agentConfig(SPELLING_CONFIG)(parts.settings) : parts.settings;
  const vocabulary = group(SPELLING_GROUPS.vocabulary).words;
  const name = group(SPELLING_GROUPS.name).words;
  // The app's own config is checked too: its header, settings and headings use words like any file.
  const skeleton = [
    APP_SPELLING_HEADER,
    settings,
    ...Object.values(APP_SPELLING_HEADINGS).flat(),
    ...parts.overrides.flatMap((override) => override.heading),
  ].join("\n");
  const checked = spellingChecked(
    new Map([...files, [SPELLING_CONFIG, skeleton]]),
    JSON.parse(files.get("package.json")).scripts?.spell,
    settings,
  );
  const known = new Set([...vocabulary, ...name].map((word) => word.toLowerCase()));
  const candidates = parts.groups
    .filter((entry) => !Object.values(SPELLING_GROUPS).includes(entry.name))
    .flatMap((entry) => entry.words)
    .filter((word) => !known.has(word.toLowerCase()));
  const words = wordsUsed(candidates, checked.values());
  const overrides = parts.overrides.flatMap((override) => {
    const texts = [...checked].filter(([target]) => matchesAny(target, override.filenames));
    const used = wordsUsed(
      override.words,
      texts.map(([, text]) => text),
    );
    if (used.length === 0) return [];
    return [
      ...override.heading.map((line) => `  ${line}`),
      "  - filename:",
      ...override.filenames.map((glob) => wordItem("      ", glob)),
      "    words:",
      ...used.map((word) => wordItem("      ", word)),
    ];
  });
  const text = [
    APP_SPELLING_HEADER.replace(/\n$/, ""),
    settings,
    "words:",
    ...wordBlock(APP_SPELLING_HEADINGS.vocabulary, vocabulary.toSorted(byWord)),
    ...wordBlock(APP_SPELLING_HEADINGS.name, name.toSorted(byWord)),
    ...wordBlock(APP_SPELLING_HEADINGS.words, words),
    ...(overrides.length > 0 ? ["overrides:", ...overrides] : []),
  ].join("\n");
  return `${text}\n`;
}

/**
 * Every profile's spelling config, from the root one and the files the profile writes, renamed as `stackra create`
 * renames them (with SPELLING_SAMPLE_NAME). Kept apart from DERIVED because it reads every file of the profile, the
 * other overlays included: run it after they are written.
 * @param read - returns a file's text by path from the repository root.
 * @param tracked - the template's tracked paths.
 * @param manifest - the parsed stackra.starter.yaml.
 * @returns each profile's overlay, shaped as `deriveOverlays` returns them.
 * @throws Error when a profile has no spelling overlay.
 */
function spellingOverlays(read, tracked, manifest) {
  const values = {
    name: SPELLING_SAMPLE_NAME,
    scope: `@${SPELLING_SAMPLE_NAME}`,
    key: SPELLING_SAMPLE_NAME.replaceAll(/[^a-z0-9]/g, ""),
  };
  const renamed = (text) =>
    (manifest.rename ?? []).reduce(
      (body, { from, to }) =>
        body.replaceAll(
          from,
          to.replaceAll(/\{(\w+)\}/g, (_, token) => values[token] ?? ""),
        ),
      text,
    );
  return Object.keys(manifest.profiles).map((profile) => {
    const files = profileFiles(manifest, profile, tracked);
    const source = files.get(SPELLING_CONFIG);
    if (source !== overlaySource(`starter/${profile}`, SPELLING_CONFIG))
      throw new Error(`stackra.starter.yaml: ${profile} has no ${SPELLING_CONFIG} overlay`);
    const texts = new Map();
    for (const [target, from] of files) {
      if (target === SPELLING_CONFIG) continue;
      const text = read(from);
      // Binary files (images, fonts) hold no words, and `stackra create` does not rename them.
      if (!text.includes("\0")) texts.set(target, renamed(text));
    }
    const text = profileSpelling(profile, read(SPELLING_CONFIG), texts);
    return {
      profile,
      path: SPELLING_CONFIG,
      source,
      text: profile === "minimal" ? clean(SPELLING_CONFIG, text) : text,
      json: false,
      markdown: false,
    };
  });
}

/** What the tests reach. */
export const STARTER_OVERLAYS = {
  BRAND_MARKS,
  DEV_SERVERS,
  FIGENTRA_TOKENS,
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
  TEMPLATE_PIECES,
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
  spelling: { byWord, spellingChecked, spellingOverlays, spellingParts, wordsUsed },
  table,
  transforms: {
    ciWorkflow,
    claudeSettings,
    fullAgents,
    fullReadme,
    productRelease,
    internalAgents,
    internalContributing,
    gitattributes,
    internalPullRequestTemplate,
    internalReadme,
    launchJson,
    lefthook,
    mcpYaml,
    miseToml,
    oxfmtConfig,
    packageJson,
    pnpmWorkspace,
    productCiWorkflow,
    productPackageJson,
    vscodeTasks,
    vscodeSettings,
    vscodeExtensions,
    withoutAgentPaths,
    workflowsReadme,
  },
};

/**
 * The text as oxfmt formats it under the target's name (its source may carry OVERLAY_SUFFIX, which oxfmt does not
 * read), so the app's own format check passes on the file it gets.
 * @param root - the repository root, whose oxfmt config applies.
 * @param target - the target path, which picks the parser.
 * @param text - the text to format.
 * @returns the formatted text.
 * @throws Error when oxfmt fails.
 */
function formatted(root, target, text) {
  // The workspace's oxfmt, or the mise-pinned one the git hooks run where no install has it.
  const oxfmt = join(root, "node_modules/.bin/oxfmt");
  const [command, args] = existsSync(oxfmt)
    ? [oxfmt, []]
    : ["mise", ["exec", "npm:oxfmt", "--", "oxfmt"]];
  const result = spawnSync(command, [...args, `--stdin-filepath=${target}`], {
    cwd: root,
    input: text,
    encoding: "utf8",
  });
  if (result.status !== 0) throw new Error(`oxfmt could not format ${target}: ${result.stderr}`);
  return result.stdout;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const root = process.cwd();
  const check = process.argv.includes("--check");
  const read = (path) => readFileSync(join(root, path), "utf8");
  const stale = [];
  /** Writes an overlay that differs from its committed file, or with `--check` records it as stale. */
  const settle = (overlay) => {
    const file = join(root, overlay.source);
    const committed = existsSync(file) ? readFileSync(file, "utf8") : undefined;
    if (sameOverlay(committed, overlay)) return;
    if (check) {
      stale.push(overlay.source);
      return;
    }
    mkdirSync(dirname(file), { recursive: true });
    // Only JSON and Markdown are compared without their layout, so only they may be reformatted; the rest is
    // compared byte for byte.
    const reformat = overlay.json || overlay.markdown;
    writeFileSync(file, reformat ? formatted(root, overlay.path, overlay.text) : overlay.text);
    console.log(`wrote ${overlay.source}`);
  };
  for (const overlay of deriveOverlays(read)) settle(overlay);
  // The word lists read every file a profile writes, the overlays above included, so they are derived only once
  // those are written (`spellingOverlays`), from the files git tracks.
  const git = spawnSync("git", ["ls-files", "-z"], { cwd: root, encoding: "utf8" });
  if (git.status !== 0) throw new Error(`git ls-files failed: ${git.stderr}`);
  const tracked = git.stdout
    .split("\0")
    .filter((path) => path !== "" && existsSync(join(root, path)));
  for (const overlay of spellingOverlays(
    read,
    tracked,
    readYamlSubset(read("stackra.starter.yaml")),
  ))
    settle(overlay);
  if (check) {
    for (const source of stale)
      console.error(
        `${source} differs from its root file; run node .github/scripts/starter-overlays.mjs`,
      );
    process.exit(stale.length > 0 ? 1 : 0);
  }
}
