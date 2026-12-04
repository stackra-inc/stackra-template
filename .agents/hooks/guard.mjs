#!/usr/bin/env node
/**
 * Stackra file contract:
 * Purpose: the agent guard, an accident guard for a cooperating agent. It does not stop a determined one: an agent
 *          that writes a script and runs it, or runs an interpreter, gets past any text guard. What closes the rest
 *          is managed settings, a guard path the agent cannot write, and no deploy or secret credentials in the
 *          agent's session. Claude Code runs it before every Bash, PowerShell, Write, Edit, MultiEdit and
 *          NotebookEdit call (two PreToolUse hooks in .claude/settings.json, one in exec form and one in shell form,
 *          so a release that reads only one still runs it; a deny from either blocks), and the OpenCode plugin in
 *          .opencode/plugins/guard/ runs it for every shell and edit call. Through the wrappers (`pnpm exec`,
 *          `npx`, `mise exec --`, `sh -c`, `eval`, `env`, `xargs`, `$(…)`, `git -C`, a package script) it denies a
 *          deploy, the production promote or migration, setting, printing or reading a secret, `git push` and the
 *          other network git, skipping the git hooks, deleting production data or a root, and writing the agent
 *          settings, this guard, the git hooks, the shell startup files, a `node` program or a file that holds
 *          secret values; it hands the other deploys, the deletes, the discards, inline JavaScript that runs a
 *          process, writes files, reads the whole environment, opens the network or imports a package, a piped
 *          patch and the tool configuration (lefthook, commitlint, mise) to the owner as an ask.
 * Boundary: reads the hook's JSON on stdin, the package.json of the call's folder (to follow `pnpm run <script>`),
 *           a patch file `git apply`, `git am` or `patch` names, and the links on a written path; prints the hook's
 *           JSON answer (nothing for an allow, so the settings' own rules still apply) and runs no command. The
 *           answer depends only on the call and those files, so both hooks give the same one. It refuses what it
 *           cannot read: an open quote or substitution, a computed command name, a computed word of a guarded
 *           program (git, stackra, runway, wrangler, encore, infisical, eas, lefthook), a computed path a command
 *           deletes, moves or writes, words `xargs`, `parallel` or `find -exec` hand a writer, a script read from
 *           stdin, nesting past MAX_DEPTH, a brace expansion past 64 words, more than MAX_WORDS words or MAX_PATHS
 *           path checks, a pattern or path past its bound, input that is not a hook payload, a PowerShell command,
 *           and its own errors. Its work is bounded (no regular expression is built from the agent's text), and the
 *           hook blocks when this file or node is missing. A NODE_OPTIONS preload in the session runs before it and
 *           is not read.
 * Runtime: node (built-ins only, no install: `node .agents/hooks/guard.mjs < payload.json`)
 * Governing contract: Stackra ADR 0293 (the agent permission tiers); ADR 0173 and ADR 0257 (secret values); the
 *                     owner's decisions of 2026-10-31 (deploys, production data, the agent settings).
 */
// Reviewed (2026-12-04) in six independent passes. A change must keep the template's everyday corpus
// (.github/scripts/__tests__/agent-guard-corpus.mjs) and the differential check (every decision compared with the
// previous guard's over the same commands) clean. Anything stronger belongs in managed settings and in a session
// without deploy or secret credentials, not in more rules here.
import { existsSync, readFileSync, realpathSync, statSync } from "node:fs";
import { builtinModules } from "node:module";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, join, posix, relative } from "node:path";
import { pathToFileURL } from "node:url";

/** How deep `sh -c`, `eval`, `$(…)` and package scripts may nest before the guard stops reading and refuses. */
export const MAX_DEPTH = 8;
/** The longest command the guard reads. */
export const MAX_LENGTH = 65_536;
/** The most words one call may hold once its braces are expanded. */
export const MAX_WORDS = 8192;
/** The most path checks one call may need (each operand once per folder a `cd` may have left it in). */
export const MAX_PATHS = 2048;
/** The longest path a glob is expanded for (PATH_MAX on Linux; macOS allows 1024). */
const MAX_PATH_LENGTH = 4096;

/** The tools that write a file. */
export const WRITE_TOOLS = new Set(["Write", "Edit", "MultiEdit", "NotebookEdit"]);

/**
 * @typedef {{ decision: "allow" | "deny" | "ask", reason?: string }} Decision
 */

/**
 * @type {Decision}
 */
const ALLOW = Object.freeze({ decision: "allow" });
/**
 * @param {string} why
 */
const deny = (why) => ({ decision: "deny", reason: `Agent guard: ${why}` });
/**
 * @param {string} why
 */
const ask = (why) => ({ decision: "ask", reason: `Agent guard: ${why}` });

/** A command the guard cannot read; it is refused. */
class Unreadable extends Error {}

// ---- reasons ---------------------------------------------------------------------------------------------------

const WHY = {
  deploy: (what) =>
    `\`${what}\` starts a deploy; a deploy and the production promote are the owner's to start, in every form (\`--dry-run\` and \`runway plan\` deploy nothing).`,
  dispatch:
    "dispatching a workflow (`…/dispatches`) starts a deploy or a release; the owner starts it.",
  gate: "approving a waiting deployment or changing an environment, ruleset or branch protection is the owner's, by hand.",
  wranglerSecret:
    "`wrangler secret put|bulk|delete` sets or removes a live Cloudflare secret; only the owner does it, by hand.",
  productionData:
    "deleting production data (an R2 bucket or object, a D1 database, a KV namespace or key, SQL DROP, DELETE or TRUNCATE on a remote D1) or changing DNS is the owner's, by hand.",
  wranglerShip:
    "`wrangler deploy|rollback|delete|preview` ships to or removes from Cloudflare on the owner's login; the owner confirms it.",
  d1Remote:
    "`wrangler d1 migrations apply --remote`, or remote SQL from a `--file` the guard does not read, changes the production database; the owner confirms it.",
  eas: "`eas submit|deploy|update`, a delete, a workflow run or a channel change ships to the stores or to users; the owner confirms it.",
  encoreSecret:
    '`encore secret set|get` handles a secret value; declare it with `secret("NAME")` and the owner sets it.',
  encoreDestroy:
    "`encore db reset` and `encore env delete` destroy a database or an environment; the owner confirms it.",
  infisical:
    "`infisical export`, `run`, `secrets` (bare, `get`, `set`) and the token commands print, hand out or write secret values; agents never run them.",
  infisicalDelete:
    "`infisical secrets delete` removes what git cannot restore; the owner confirms it.",
  keychain:
    "`security find-*-password`, `dump-keychain` and `export` read the owner's keychain; agents never read a credential.",
  printsEnv:
    "printing the environment (`printenv`, a bare `env`, `export -p`, `declare -p|-x`, a bare `set`, `jq env`, awk's `ENVIRON`, `launchctl getenv`) can leak a token; echo the one variable you need.",
  processEnv:
    "`ps -E`, `ps eww` and `launchctl procinfo` print other processes' environments; use `ps -o pid,command`.",
  procEnviron: "`/proc/<pid>/environ` holds a process's whole environment, tokens included.",
  secretVar: (name) =>
    `\`$${name}\` puts a secret into the command line or the transcript; let the program that needs it read its own environment.`,
  indirect:
    "`${!name}` expands a variable whose name is computed, which can be a token; echo the one variable you need.",
  secretFile: (path) =>
    `\`${path}\` holds secret values; no command reads, copies, writes or prints it (names only, the owner sets the values).`,
  inbox:
    "the secrets inbox (~/Secrets-inbox and the import confirm key) is never read, listed, copied or written by an agent.",
  protectedFile: (path) =>
    `\`${path}\` is the agent settings or the agent guard; only the owner changes it.`,
  hookFile: (path) =>
    `\`${path}\` holds the git hooks or git's configuration (or lefthook's local override); changing it can skip the hooks, so only the owner does.`,
  startupFile: (path) =>
    `\`${path}\` is a shell startup file: a function or alias in it can replace any command, the guard's included; only the owner changes it.`,
  startupEnv: (name) =>
    `\`${name}\` makes a shell read another startup file, which can replace any command; only the owner sets it.`,
  toolConfig: (path) =>
    `\`${path}\` configures the git hooks, the commit checks or the tool versions and environment (mise), which run before and around every command; the owner confirms a change.`,
  nodeOptions:
    "NODE_OPTIONS (or a mise setting) that preloads code (`--require`, `--import`, `--loader`, `_.source`, a `path:` tool) runs before the guard and can switch it off; only the owner sets it.",
  fedWriter: (how) =>
    `${how} hands the words it reads to a program that deletes, moves or writes, so the guard cannot see the paths; name the files, or write the list out first.`,
  mergeInto: (path) =>
    `copying, syncing or extracting into \`${path}\`, or changing modes under it, can overwrite or lock the agent settings, the guard, the git hooks or the shell startup files it holds; use a narrower folder.`,
  nodeInline:
    "code given inline or on stdin names a deploy, a secret, a secret variable or a guarded file or folder; the guard cannot read code, so this is refused.",
  nodeCode:
    "JavaScript given inline (`-e`, `-p`, `eval`) or on stdin runs a process, writes files, reads the whole environment, opens the network, evaluates code or imports a package; the owner confirms it, or put it in a script file.",
  stdinCode:
    "code read from a pipe or a file on stdin cannot be read by the guard; the owner confirms it, or put it in a script file.",
  nodeBinary: (path) =>
    `\`${path}\` is named \`node\`: a file of that name earlier on PATH would run instead of node, the guard's hook included; only the owner installs node.`,
  envExample: (path) =>
    `\`${path}\` is changed by the owner: the Claude Code settings deny editing \`.env.*\`, and the guard follows them on every route.`,
  patchTouches: (path) =>
    `the patch changes \`${path}\`, a guarded file; only the owner applies it.`,
  patchUnread:
    "the patch comes from a pipe or a file the guard cannot read yet, so it cannot see which files it changes; the owner confirms it, or write the patch to a file first.",
  prodMigrate:
    "migrating a production database is the owner's; run the migration against a local or preview database.",
  deployTask: (name) =>
    `a task or script named \`${name}\` deploys or releases; a deploy and a release are the owner's to start.`,
  pkgRace:
    "this call changes package.json and runs a package manager in the same breath, so the guard read the old scripts; change package.json in one call and run it in the next.",
  computedPath: (path) =>
    `\`${path}\` is a path the guard cannot read (a variable, \`$(…)\` or \`{}\`) for a command that deletes, moves or writes; write the path out.`,
  unknownCd:
    "a relative path follows a `cd` the guard cannot place; `cd` to a written-out folder, or give the full path.",
  rmRoot: (path) =>
    `removing \`${path}\` (a top-level folder, home, a folder in home or above it, the project or one of its parents, a \`.git\` or anything in it, a bare \`*\`) loses what git cannot restore; never an agent's.`,
  findReaches: (start) =>
    `\`find ${start}\` with \`-delete\` or a writing \`-exec\` can reach the agent settings, the guard or the git hooks; start in a narrower folder or match narrower names.`,
  discard:
    "this discards uncommitted work (`reset --hard`, `checkout -f`, `checkout .`, `restore .`, `switch --discard-changes`), maybe another agent's in a shared checkout; the owner confirms it. Name the paths, or commit first.",
  stash: (verb) =>
    `\`git stash ${verb}\` acts on \`refs/stash\`, which every worktree shares, so it can take another agent's work; use a WIP commit, or name the entry (\`git stash apply stash@{1}\`).`,
  computedArg: (name) =>
    `a word of \`${name}\` is computed (a variable, \`$(…)\`, a function's arguments, a glob, \`{}\`), so the guard cannot read what it runs; write the words out.`,
  powershell:
    "the guard reads POSIX shell only, so a PowerShell command cannot be checked and is refused; use the Bash tool.",
  gh: "`gh` runs on the owner's GitHub login; agents never run it, in any form (the settings deny it too).",
  push: "`git push` is the owner's, in every form (wrappers, `-C`, `-c`, `sh -c`); commit, then report the branch.",
  networkGit:
    "network git (fetch, pull, clone, ls-remote, submodule, subtree, credential, pack plumbing) runs on the owner's credentials; the owner runs it.",
  hooksSkip: (how) =>
    `${how} skips the git hooks, which is never allowed; let them run and fix what they report.`,
  gitProgram: (what) =>
    `\`${what}\` makes git run another program, read another configuration or redirect a remote; use plain git.`,
  gitConfig: (key) =>
    `\`git config ${key}\` can make git run a program or change hooks, aliases or credentials; only display and identity keys are an agent's to set.`,
  releaseTag:
    "release tags (`<package>@x.y.z`) are made by CI from a merged version pull request, never by hand.",
  gitClean: "`git clean -f` deletes untracked files git cannot restore; the owner confirms it.",
  changesetVersion:
    "`changeset version` runs in CI's version pull request, never locally; add a changeset instead.",
  publish:
    "a registry publish releases a version nobody can cleanly take back; the owner confirms it.",
  schemaPush:
    "migrations are SQL files the app applies when it runs; never push a schema straight to a database.",
  dropDatabase: "dropping a database or a schema is the owner's decision.",
  man: "`man -P|-H|-B|-T|-C` and their long forms run another program; read the page with plain `man <page>`.",
  computed:
    "the command name is computed (`$x …`, `$(…) …`, a glob or a brace), so the guard cannot read what runs; write the name out.",
  opaque:
    "a shell or a program runs text the guard cannot read (`… | sh`, `bash /dev/stdin`, `bash <(…)`, `source /dev/stdin`, `xargs` adding words to a guarded program); run the commands directly.",
  unattended:
    "`npx`, `pnpx`, `pnpm dlx`, `npm exec`, `yarn dlx` and `bunx` run unreviewed registry code; an unattended OpenCode run never does.",
  unreadable: (what) => `the command cannot be read (${what}); write it more plainly.`,
};

// ---- paths -----------------------------------------------------------------------------------------------------

/** The agent settings, the guard and the OpenCode plugins: never written by an agent. */
const PROTECTED_FILE =
  /(?:^|\/)(?:\.claude\/settings(?:\.local)?\.json|\.agents\/hooks(?:\/.*)?|\.opencode\/plugins(?:\/.*)?|opencode\.jsonc?)$/i;
/** The folders that hold them, for a command that removes, moves or links a whole folder. */
const PROTECTED_DIR = /(?:^|\/)(?:\.claude|\.agents|\.opencode)$/i;
/** The git hooks, git's configuration and lefthook's local override: writing one can skip the hooks. */
const HOOK_FILE =
  /(?:^|\/)(?:\.git\/(?:[^/]+\/)*(?:hooks(?:\/.*)?|info(?:\/.*)?|config(?:\.worktree)?)|\.?lefthook-local\.ya?ml)$/i;
/** Git's configuration under home. */
const HOME_HOOK_FILE = /^(?:\.gitconfig|\.config\/git(?:\/.*)?)$/;
/** Shell startup files, wherever they are (`ZDOTDIR` can point anywhere): one can replace any command. */
const STARTUP_FILE =
  /(?:^|\/)(?:\.zshenv|\.zshrc|\.zprofile|\.zlogin|\.zlogout|\.bashrc|\.bash_profile|\.bash_login|\.bash_logout|\.profile|\.kshrc|\.mkshrc|\.config\/fish\/(?:config\.fish|conf\.d(?:\/.*)?))$/;
/** Variables that make a shell read another startup file. `ENV` counts only when it names a file. */
const STARTUP_ENV = /^(?:BASH_ENV|ZDOTDIR)=|^ENV=.*[/~.]/;
/** The git hooks' and the commit checks' configuration, and mise's (tools and environment): the owner confirms. */
const TOOL_CONFIG =
  /(?:^|\/)(?:\.?lefthook\.ya?ml|\.lefthook(?:\/.*)?|commitlint\.config\.[cm]?[jt]s|\.commitlintrc(?:\.(?:json|ya?ml|[cm]?[jt]s))?|\.?mise(?:\.[\w-]+)?\.toml|\.mise\/config(?:\.[\w-]+)?\.toml|mise\/config\.toml|\.tool-versions)$/i;
/** mise settings that run code before node starts. */
const MISE_CODE = /NODE_OPTIONS|\b_\.source\b|\bpath:/;
/** Names a folder holds when the agent settings, the guard, the git hooks or a startup file are in it. */
const HOLDS =
  ".claude .agents .opencode opencode.json opencode.jsonc .git lefthook.yml lefthook-local.yml .zshenv .zshrc .bashrc .bash_profile .profile .gitconfig mise.toml".split(
    " ",
  );
/** The longest name or pattern a glob test reads; past it the guard assumes a match (and refuses). */
const MAX_GLOB = 1024;
/** The names a glob is tried against: each segment of a guarded path. */
const GUARDED_NAMES =
  ".claude .agents .opencode .git hooks guard.mjs plugins guard index.mjs settings.json settings.local.json config info".split(
    " ",
  );
/** Guarded files at the project's root, tried only where a glob names the call's folder or one above it. */
const ROOT_NAMES = ["opencode.json", "opencode.jsonc", "lefthook-local.yml", "lefthook-local.yaml"];
/** A path a glob segment may also name that is no guarded name. */
const OTHER = "\u0002";
/** A character that makes an unquoted word a glob (`*`, `?`, `[`): the shell expands it, so its paths are computed. */
const GLOB = /[*?[]/;

/** The length of the glob token at `p` of `pattern` when it matches the character `c`, else 0. */
function globStep(pattern, p, c) {
  const t = pattern[p];
  if (t === "?") return 1;
  const close = t === "[" ? pattern.indexOf("]", p + 2) : -1;
  if (close < 0) return t === c ? 1 : 0;
  let body = pattern.slice(p + 1, close);
  const negate = body[0] === "!" || body[0] === "^";
  if (negate) body = body.slice(1);
  let hit = false;
  for (let k = 0; k < body.length && !hit; k++) {
    const range = body[k + 1] === "-" && k + 2 < body.length;
    hit = range ? c >= body[k] && c <= body[k + 2] : body[k] === c;
    if (range) k += 2;
  }
  return hit !== negate ? close - p + 1 : 0;
}

/**
 * True when the shell glob `pattern` matches `name` (`*` matches any run of characters, `/` too, as find's `-path`
 * does). A leading dot is matched only by a leading dot, as the shell does, unless `dots` (find's `-name`). Linear
 * backtracking to the last `*` only, so the work is bounded by the two lengths; past MAX_GLOB it assumes a match.
 */
function globMatch(name, pattern, dots = false) {
  if (name.length > MAX_GLOB || pattern.length > MAX_GLOB) return true;
  if (!dots && name.startsWith(".") && !pattern.startsWith(".")) return false;
  let n = 0;
  let p = 0;
  let star = -1;
  let from = 0;
  while (n < name.length) {
    const step = p < pattern.length && pattern[p] !== "*" ? globStep(pattern, p, name[n]) : 0;
    if (p < pattern.length && pattern[p] === "*") {
      star = p++;
      from = n;
    } else if (step > 0) {
      p += step;
      n++;
    } else if (star >= 0) {
      p = star + 1;
      n = ++from;
    } else return false;
  }
  while (pattern[p] === "*") p++;
  return p === pattern.length;
}

/**
 * Why writing (or, with `whole`, removing, moving or linking) the absolute path `abs` is the owner's, or undefined.
 * @param {string} abs
 * @param {string} shown the path as the command wrote it
 * @param {{ home: string, whole?: boolean, cwd?: string }} options
 */
function guarded(abs, shown, { home, whole = false, cwd }) {
  if (PROTECTED_FILE.test(abs) || (whole && PROTECTED_DIR.test(abs)))
    return WHY.protectedFile(shown);
  if (HOOK_FILE.test(abs)) return WHY.hookFile(shown);
  if (abs.startsWith(`${home}/`) && HOME_HOOK_FILE.test(abs.slice(home.length + 1)))
    return WHY.hookFile(shown);
  if (STARTUP_FILE.test(abs)) return WHY.startupFile(shown);
  if (whole) {
    const parentOfCwd = cwd !== undefined && (cwd === abs || cwd.startsWith(`${abs}/`));
    const root =
      /^\/[^/]*$/.test(abs) || abs === home || home.startsWith(`${abs}/`) || dirname(abs) === home;
    const git = /(?:^|\/)\.git(?:\/|$)/.test(abs) && !abs.endsWith(".lock");
    if (root || git || parentOfCwd) return WHY.rmRoot(shown);
  }
  return undefined;
}

/**
 * True when `abs` would be a program named `node` (not a folder, not inside node_modules): one earlier on PATH runs instead.
 * @param {string} abs
 */
function nodeProgram(abs) {
  if (!/(?:^|\/)node(?:\.exe)?$/i.test(abs) || /(?:^|\/)node_modules\//.test(abs)) return false;
  try {
    return !statSync(abs).isDirectory();
  } catch {
    return true;
  }
}

/** The example env file: names only, but the settings deny editing `.env.*`, so the guard denies writing it. */
const ENV_EXAMPLE = /(?:^|\/)\.env(?:\.[^/]*)?\.example$/i;

/**
 * Why changing the tool configuration at `abs` is the owner's to confirm, or undefined.
 * @param {string} abs
 * @param {string} shown
 */
const configured = (abs, shown) => (TOOL_CONFIG.test(abs) ? WHY.toolConfig(shown) : undefined);

/**
 * True when the folder `abs` holds a guarded file at or below it: a root, home or one of its parents, the call's
 * folder or one of its parents, a guarded folder, or a folder with one of the HOLDS names in it.
 * @param {string} abs
 * @param {Context} ctx
 */
function holds(abs, ctx) {
  /**
   * @param {string} d
   */
  const above = (d) => d === abs || d.startsWith(`${abs}/`);
  if (abs === "/" || above(ctx.home) || ctx.dirs.some(above)) return true;
  if (guarded(abs, abs, { home: ctx.home, whole: true })) return true;
  if (/(?:^|\/)(?:\.claude|\.agents|\.opencode|\.git|hooks|plugins|\.config)$/.test(abs))
    return true;
  return HOLDS.some((n) => existsSync(join(abs, n)));
}

/** Each folder's resolved path (or null when it does not exist), for one decision: cleared by `decide`. */
const REALPATHS = new Map();

/** `abs` with the links in its longest existing part resolved, so a linked folder cannot hide a guarded file. */
function real(abs) {
  /**
   * @type {string[]}
   */
  const rest = [];
  for (let head = abs; ; head = dirname(head)) {
    if (!REALPATHS.has(head)) {
      try {
        REALPATHS.set(head, realpathSync(head));
      } catch {
        REALPATHS.set(head, null);
      }
    }
    const found = REALPATHS.get(head);
    if (found !== null) return posix.join(found, ...rest);
    if (head === dirname(head)) return abs;
    rest.unshift(basename(head));
  }
}

/** The paths an absolute glob can name: each glob segment as every guarded name it matches, or another name. */
function globPaths(abs, cwd) {
  if (abs.length > MAX_PATH_LENGTH)
    throw new Unreadable(`a path longer than ${MAX_PATH_LENGTH} characters`);
  const at = cwd.split("/");
  let out = [""];
  abs
    .split("/")
    .slice(1)
    .forEach((seg, i) => {
      out = out
        .flatMap((o) => {
          const above = cwd === (o || "/") || cwd.startsWith(`${o}/`);
          const names = GLOB.test(seg)
            ? [...GUARDED_NAMES, ...(above ? ROOT_NAMES : []), at[i + 1] ?? OTHER, OTHER]
            : [seg];
          return names
            .filter((n) => n === seg || n === OTHER || globMatch(n, seg))
            .map((n) => `${o}/${n}`);
        })
        .slice(0, 512);
    });
  return out;
}

/** File names that hold secret values. A `.example` file holds names only. */
const SECRET_NAME = [
  /^\.env(?:[.*?[].*)?$/i,
  /^\.dev\.vars$/i,
  /^\.ci-env$/i,
  /^\.sentryclirc$/i,
  /\.secrets(?:\.|$)/i,
  /^secrets?\.(?:json|ya?ml|env|cue)$/i,
  /^credentials?\.json$/i,
  /\.(?:pem|key|p12|pfx)$/i,
  /^id_(?:rsa|dsa|ecdsa|ed25519)(?:_[^.]*)?$/,
];
/** Credential files under home: gh, git, ssh, cloud, cluster, registry and CLI logins, sops keys, the confirm key. */
const HOME_SECRET =
  /^(?:\.config\/(?:gh|gcloud|infisical|sops|op)\/|\.git-credentials$|\.ssh\/id_|\.aws\/|\.azure\/|\.kube\/|\.terraform\.d\/|\.sops\/|\.gnupg\/|\.npmrc$|\.netrc$|\.docker\/config\.json$|\.wrangler\/|Library\/Preferences\/\.wrangler\/|\.expo\/|Library\/Application Support\/(?:encore|sops)\/|\.stackra\/secrets-confirm\.key$)/;
/** The owner's secrets inbox and the import confirm key, in any letter case (macOS paths ignore case). */
const INBOX = /secrets-inbox|secrets-confirm\.key/i;

/**
 * True when `token` (a word of a command, or a file path) names a file that holds secret values.
 * @param {string} token
 * @param {string} [home]
 */
export function isSecretPath(token, home = homedir()) {
  const s = token.trim().replaceAll(/^['"]+|['"]+$/g, "");
  const expanded = s.replace(/^(?:~|\$HOME|\$\{HOME\})(?=\/)/, home);
  if (expanded.startsWith(`${home}/`) && HOME_SECRET.test(expanded.slice(home.length + 1)))
    return true;
  const name = s.slice(s.lastIndexOf("/") + 1);
  return !/\.example$/i.test(name) && SECRET_NAME.some((rx) => rx.test(name));
}

/** Paths a tool owns, with why an agent does not write them. */
const OWNED_PATHS = [
  [
    /(?:^|\/)pnpm-lock\.yaml$/,
    "`pnpm-lock.yaml` is written by pnpm; run `pnpm install` or `pnpm add` instead.",
  ],
  [
    /(?:^|\/)CHANGELOG\.md$/,
    "`CHANGELOG.md` is written by Changesets from a changeset; never edit it by hand.",
  ],
  [/(?:^|\/)dist\//, "`dist/` is build output; change the source and rebuild."],
  [
    /(?:^|\/)(?:encore\.gen|\.encore)\//,
    "`encore.gen/` and `.encore/` are generated by the Encore CLI; change the source that produces them.",
  ],
  [
    /(?:^|\/)apps\/mobile\/(?:ios|android)\//,
    "`apps/mobile/ios` and `android` are generated by `expo prebuild`; change app.json or a config plugin.",
  ],
  [/(?:^|\/)uniwind-types\.d\.ts$/, "`uniwind-types.d.ts` is generated by Uniwind."],
  [
    /(?:^|\/)\.mcp\.json$/,
    "`.mcp.json` is generated from `.mcp.yaml` by `stackra mcp sync`; edit `.mcp.yaml`.",
  ],
];

/**
 * The text a file tool writes: Write's content, Edit's new string, MultiEdit's new strings, a notebook cell.
 * @param {Record<string, any>} input
 */
const writtenText = (input) =>
  [
    input.content,
    input.new_string,
    input.new_source,
    ...(input.edits ?? []).map((e) => e?.new_string),
  ]
    .filter((t) => typeof t === "string")
    .join("\n");

/**
 * The decision for a file tool's write of `file`.
 * @param {unknown} file
 * @param {{ cwd: string, home?: string, input?: Record<string, any> }} ctx
 * @returns {Decision}
 */
export function decideWrite(file, { cwd, home = homedir(), input = {} }) {
  if (typeof file !== "string" || file === "")
    return deny("the call names no file, so the guard cannot check it.");
  REALPATHS.clear();
  const path = posix.resolve(cwd, file.replaceAll("\\", "/"));
  for (const p of new Set([path, real(path)])) {
    const why = guarded(p, file, { home });
    if (why) return deny(why);
    if (INBOX.test(p)) return deny(WHY.inbox);
    if (nodeProgram(p)) return deny(WHY.nodeBinary(file));
    if (ENV_EXAMPLE.test(p)) return deny(WHY.envExample(file));
    if (isSecretPath(p, home) || /(?:^|\/)\.env[^/]*$/i.test(p)) return deny(WHY.secretFile(file));
    const config = configured(p, file);
    if (config && /mise|tool-versions/i.test(p) && MISE_CODE.test(writtenText(input)))
      return deny(WHY.nodeOptions);
    if (config) return ask(config);
  }
  // The generated paths are the project's: a file outside it (`~/dist/…`, a scratch folder) is not one of them.
  const inside = relative(cwd, path).replaceAll("\\", "/");
  if (inside === ".." || inside.startsWith("../") || isAbsolute(inside)) return ALLOW;
  const owned = OWNED_PATHS.find(([rx]) => rx.test(inside));
  return owned ? deny(owned[1]) : ALLOW;
}

// ---- the shell lexer -------------------------------------------------------------------------------------------
// A small lexer for the shell's grammar, not a shell: quotes, escapes, `$(…)`, backticks, `<(…)`, `${…}`, here
// documents, operators and redirects. What it cannot place it refuses (`Unreadable`), so a misread fails closed.

/** Stands for a substitution's output inside a word: its value is unknown until it runs. */
const SUB = "\u0001";

/**
 * @typedef {{ value: string, quoted: boolean, dynamic: boolean, braces: boolean, expansions: string[],
 *   heredoc?: string, heredocQuoted?: boolean, found?: boolean }} Word
 * @typedef {{ type: "word", word: Word } | { type: "op", value: string }} Token
 */

/** The three-character shell operators, tried before the two-character ones so `<<<` is not read as `<<`. */
const OPS3 = new Set(["<<<", "<<-", "&>>"]);
/** The two-character shell operators, tried before a single character. */
const OPS2 = new Set(["&&", "||", ";;", "|&", ">>", "<<", ">&", "<&", "&>", ">|", "<>"]);
/** The redirect operators: the word after one is a file, not an argument of the command. */
const REDIRECTS = new Set("< > >> << <<- <<< >& <& &> &>> >| <>".split(" "));
/** The redirects that write or truncate their file, so their target is checked as a write. */
const WRITES = new Set([">", ">>", "&>", "&>>", ">|", "<>"]);

/** The index of the `"` that closes a double-quoted string opened before `from`. */
function closeDouble(text, from) {
  for (let j = from; j < text.length; j++) {
    const c = text[j];
    if (c === "\\") j++;
    else if (c === '"') return j;
    else if (c === "$" && text[j + 1] === "(") j = matching(text, j + 1);
    else if (c === "`") j = closeBacktick(text, j + 1);
  }
  throw new Unreadable("an open double quote");
}

/** The index of the backtick that closes one opened before `from`. */
function closeBacktick(text, from) {
  for (let j = from; j < text.length; j++) {
    if (text[j] === "\\") j++;
    else if (text[j] === "`") return j;
  }
  throw new Unreadable("an open backtick");
}

/** The index after the bodies of the here documents `docs`, which start at `from`. */
function skipBodies(text, from, docs) {
  let j = from;
  for (const { delimiter, strip } of docs) {
    for (;;) {
      if (j >= text.length) throw new Unreadable("a here document without its delimiter");
      const eol = text.indexOf("\n", j);
      const line = text.slice(j, eol < 0 ? text.length : eol);
      j = eol < 0 ? text.length : eol + 1;
      if ((strip ? line.replace(/^\t+/, "") : line) === delimiter) break;
    }
  }
  return j;
}

/** A here-document operator (`<<` or `<<-`, not `<<<`) and its delimiter, at the start of `rest`. */
const HEREDOC = /^<<(-?)[ \t]*(?:'([^'\n]*)'|"([^"\n]*)"|([^\s;&|<>()'"`]+))/;

/**
 * The index of the `)` that closes the `(` at `open`. A here document's body and a comment are skipped, since a
 * quote or a paren in them is text, and so is a `case` pattern's `)`.
 */
function matching(text, open) {
  let depth = 0;
  /** `case` … `esac` open at each depth. */
  const cases = [0];
  /**
   * @type {{ delimiter: string, strip: boolean }[]}
   */
  let docs = [];
  for (let j = open; j < text.length; j++) {
    const c = text[j];
    const wordStart = j > open && /[\s;&|(]/.test(text[j - 1]);
    const keyword = wordStart ? /^(?:case|esac)(?=[\s;)]|$)/.exec(text.slice(j, j + 5))?.[0] : "";
    if (keyword) {
      cases[depth] += keyword === "case" ? 1 : -1;
      j += 3;
    } else if (c === "#" && wordStart) {
      j = text.indexOf("\n", j) - 1;
      if (j < 0) break;
    } else if (c === "\n" && docs.length > 0) {
      j = skipBodies(text, j + 1, docs) - 1;
      docs = [];
    } else if (c === "<" && text[j + 1] === "<" && text[j + 2] !== "<") {
      const m = HEREDOC.exec(text.slice(j));
      if (m) {
        docs.push({ strip: m[1] === "-", delimiter: m[2] ?? m[3] ?? m[4].replaceAll("\\", "") });
        j += m[0].length - 1;
      } else j++;
    } else if (c === "\\") j++;
    else if (c === "'") {
      j = text.indexOf("'", j + 1);
      if (j < 0) break;
    } else if (c === '"') j = closeDouble(text, j + 1);
    else if (c === "`") j = closeBacktick(text, j + 1);
    else if (c === "(") cases[++depth] = 0;
    else if (c === ")" && !(cases[depth] > 0) && --depth === 0) return j;
  }
  throw new Unreadable("an open `$(` or `(`");
}

/** The text of an ANSI-C quoted string (`$'…'`) and the index after its closing quote. */
function ansiC(text, from) {
  let out = "";
  for (let j = from; j < text.length; j++) {
    const c = text[j];
    if (c === "'") return [out, j + 1];
    if (c !== "\\") {
      out += c;
      continue;
    }
    const n = text[++j];
    const simple = {
      n: "\n",
      t: "\t",
      r: "\r",
      e: "\u001b",
      a: "\u0007",
      "\\": "\\",
      "'": "'",
      '"': '"',
    };
    if (n in simple) out += simple[n];
    else if (n === "x") {
      const hex = /^[0-9a-fA-F]{1,2}/.exec(text.slice(j + 1))?.[0] ?? "";
      out += String.fromCodePoint(Number.parseInt(hex || "0", 16));
      j += hex.length;
    } else if (/[0-7]/.test(n ?? "")) {
      const oct = /^[0-7]{1,3}/.exec(text.slice(j))?.[0] ?? "0";
      out += String.fromCodePoint(Number.parseInt(oct, 8));
      j += oct.length - 1;
    } else out += `\\${n ?? ""}`;
  }
  throw new Unreadable("an open `$'`");
}

/**
 * A word as written, with nothing quoted or computed in it.
 * @param {string} value
 * @returns {Word}
 */
const plainWord = (value) => ({
  value,
  quoted: false,
  dynamic: false,
  braces: false,
  expansions: [],
});

/** The index of the `]]` that closes a `[[` test whose words start at `from`. */
function closeTest(text, from) {
  for (let j = from; j < text.length; j++) {
    const c = text[j];
    if (c === "\\") j++;
    else if (c === "'") {
      j = text.indexOf("'", j + 1);
      if (j < 0) break;
    } else if (c === '"') j = closeDouble(text, j + 1);
    else if (c === "`") j = closeBacktick(text, j + 1);
    else if ("$<>".includes(c) && text[j + 1] === "(") j = matching(text, j + 1);
    else if (
      text.startsWith("]]", j) &&
      /\s/.test(text[j - 1]) &&
      /^[\s;&|)]?$/.test(text[j + 2] ?? "")
    )
      return j;
  }
  throw new Unreadable("an open `[[`");
}

/** Every expansion name and substitution text in a here-document body that the shell expands. */
function scanExpansions(text, word, nested) {
  for (let j = 0; j < text.length; j++) {
    const c = text[j];
    if (c === "\\") j++;
    else if (c === "`") {
      const e = closeBacktick(text, j + 1);
      nested.push(text.slice(j + 1, e));
      j = e;
    } else if (c === "$" && text[j + 1] === "(" && text[j + 2] !== "(") {
      const e = matching(text, j + 1);
      nested.push(text.slice(j + 2, e));
      j = e;
    } else if (c === "$") {
      const name = /^\{?([A-Za-z_]\w*)/.exec(text.slice(j + 1))?.[1];
      if (name) word.expansions.push(name);
    }
  }
}

/**
 * Splits shell text into words and operators, and collects the text of every substitution (`$(…)`, backticks,
 * `<(…)`, `>(…)`), which runs too.
 * @param {string} text
 * @returns {{ tokens: Token[], nested: string[] }}
 */
export function lex(text) {
  /**
   * @type {Token[]}
   */
  const tokens = [];
  /**
   * @type {string[]}
   */
  const nested = [];
  /**
   * @type {{ at: number, strip: boolean }[]}
   */
  let pending = [];
  /**
   * @type {Word | null}
   */
  let word = null;
  const start = () => (word ??= plainWord(""));
  const end = () => {
    if (word) tokens.push({ type: "word", word });
    word = null;
  };
  /** True when the next word starts a command: first, after an operator other than a redirect, or a keyword. */
  const commandStart = () => {
    const last = tokens.at(-1);
    if (last === undefined) return true;
    if (last.type === "op") return !REDIRECTS.has(last.value);
    return !last.word.quoted && KEYWORDS.has(last.word.value);
  };
  /** Reads the bodies of the here documents opened on the line that ends before `from`. */
  const bodies = (from) => {
    let j = from;
    for (const { at, strip } of pending) {
      const token = tokens[at];
      if (token?.type !== "word") throw new Unreadable("a here document without its delimiter");
      const delimiter = token.word.value;
      const lines = [];
      while (j < text.length) {
        const eol = text.indexOf("\n", j);
        const line = text.slice(j, eol < 0 ? text.length : eol);
        j = eol < 0 ? text.length : eol + 1;
        if ((strip ? line.replace(/^\t+/, "") : line) === delimiter) break;
        lines.push(line);
      }
      token.word.heredoc = lines.join("\n");
      token.word.heredocQuoted = token.word.quoted;
      if (!token.word.quoted) scanExpansions(token.word.heredoc, token.word, nested);
    }
    pending = [];
    return j;
  };
  /** Reads a `$` form at `j` into the current word; returns the index after it. */
  const dollar = (j, inDouble) => {
    const n = text[j + 1];
    const w = start();
    if (n === "(" && text[j + 2] === "(") {
      const close = text.indexOf("))", j + 3);
      if (close < 0) throw new Unreadable("an open `$((`");
      w.value += SUB;
      w.dynamic = true;
      return close + 2;
    }
    if (n === "(") {
      const close = matching(text, j + 1);
      nested.push(text.slice(j + 2, close));
      w.value += SUB;
      w.dynamic = true;
      return close + 1;
    }
    if (n === "{") {
      const close = text.indexOf("}", j + 2);
      if (close < 0) throw new Unreadable("an open `${`");
      const inner = text.slice(j + 2, close);
      if (/\$\(|`/.test(inner)) throw new Unreadable("a substitution inside `${…}`");
      const name = /^!|^([A-Za-z_]\w*)/.exec(inner)?.[0];
      if (name) w.expansions.push(name);
      w.value += `\${${inner}}`;
      w.dynamic = true;
      return close + 1;
    }
    // bash's locale string `$"push"` is the double-quoted `"push"`.
    if (n === '"' && !inDouble) return j + 1;
    if (n === "'" && !inDouble) {
      const [decoded, after] = ansiC(text, j + 2);
      w.value += decoded;
      w.quoted = true;
      return after;
    }
    const name = /^[A-Za-z_]\w*/.exec(text.slice(j + 1))?.[0];
    if (name) {
      w.expansions.push(name);
      w.value += `$${name}`;
      w.dynamic = true;
      return j + 1 + name.length;
    }
    if (n !== undefined && /[0-9@*#?$!-]/.test(n)) {
      w.value += `$${n}`;
      w.dynamic = true;
      return j + 2;
    }
    w.value += "$";
    return j + 1;
  };

  let i = 0;
  while (i < text.length) {
    const c = text[i];
    if (c === "\\") {
      if (text[i + 1] === "\n") i += 2;
      else {
        const w = start();
        w.value += text[i + 1] ?? "";
        w.quoted = true;
        i += 2;
      }
    } else if (c === " " || c === "\t" || c === "\r") {
      end();
      i++;
    } else if (c === "\n") {
      end();
      tokens.push({ type: "op", value: ";" });
      i = bodies(i + 1);
    } else if (c === "#" && word === null) {
      while (i < text.length && text[i] !== "\n") i++;
    } else if (word === null && /^\[\[\s/.test(text.slice(i, i + 3)) && commandStart()) {
      // `[[ … ]]` is one test: its words are text (`=~ ^(a|b)$` holds no pipe), its substitutions run.
      const close = closeTest(text, i + 2);
      const inner = plainWord(text.slice(i + 2, close));
      inner.quoted = true;
      scanExpansions(inner.value, inner, nested);
      tokens.push(
        { type: "word", word: plainWord("[[") },
        { type: "word", word: inner },
        { type: "word", word: plainWord("]]") },
      );
      i = close + 2;
    } else if (c === "'") {
      const close = text.indexOf("'", i + 1);
      if (close < 0) throw new Unreadable("an open single quote");
      const w = start();
      w.value += text.slice(i + 1, close);
      w.quoted = true;
      i = close + 1;
    } else if (c === '"') {
      const w = start();
      w.quoted = true;
      let j = i + 1;
      while (j < text.length && text[j] !== '"') {
        const ch = text[j];
        if (ch === "\\") {
          const n = text[j + 1];
          if (n === "\n") j += 2;
          else if (n !== undefined && '"\\$`'.includes(n)) {
            w.value += n;
            j += 2;
          } else {
            w.value += ch;
            j++;
          }
        } else if (ch === "$") j = dollar(j, true);
        else if (ch === "`") {
          const close = closeBacktick(text, j + 1);
          nested.push(text.slice(j + 1, close));
          w.value += SUB;
          w.dynamic = true;
          j = close + 1;
        } else {
          w.value += ch;
          j++;
        }
      }
      if (j >= text.length) throw new Unreadable("an open double quote");
      i = j + 1;
    } else if (c === "$") {
      i = dollar(i, false);
    } else if (c === "`") {
      const close = closeBacktick(text, i + 1);
      nested.push(text.slice(i + 1, close));
      const w = start();
      w.value += SUB;
      w.dynamic = true;
      i = close + 1;
    } else if ((c === "<" || c === ">") && text[i + 1] === "(") {
      const close = matching(text, i + 1);
      nested.push(text.slice(i + 2, close));
      const w = start();
      w.value += SUB;
      w.dynamic = true;
      i = close + 1;
    } else if (";&|()<>".includes(c)) {
      // A file descriptor before a redirect (`2>`, `2>&1`) is part of the operator.
      /**
       * @type {Word | null}
       */
      const current = word;
      if ((c === "<" || c === ">") && current && /^\d+$/.test(current.value) && !current.quoted)
        word = null;
      end();
      const three = text.slice(i, i + 3);
      const two = text.slice(i, i + 2);
      const value = OPS3.has(three) ? three : OPS2.has(two) ? two : c;
      tokens.push({ type: "op", value });
      if (value === "<<" || value === "<<-")
        pending.push({ at: tokens.length, strip: value === "<<-" });
      i += value.length;
    } else {
      const w = start();
      if (c === "{") w.braces = true;
      w.value += c;
      i++;
    }
  }
  end();
  if (pending.length > 0) bodies(text.length);
  return { tokens, nested };
}

/**
 * A word's brace expansion (`a{b,c}` is `ab ac`, `{a..c}` is `a b c`); a word without braces is itself. Past 64
 * words it is refused, which also bounds the work (each group at most doubles the words).
 */
function braceExpand(value) {
  let words = [value];
  for (let changed = true; changed;) {
    changed = false;
    words = words.flatMap((w) => {
      const m = /^(.*?)\{([^{}]*(?:,|\.\.)[^{}]*)\}(.*)$/s.exec(w);
      if (!m) return [w];
      changed = true;
      const [, head, body, tail] = m;
      const range = /^(-?\d+)\.\.(-?\d+)$|^([a-zA-Z])\.\.([a-zA-Z])$/.exec(body);
      /**
       * @type {string[]}
       */
      let parts = body.split(",");
      if (range) {
        const num = range[1] !== undefined;
        const [a, b] = num
          ? [Number(range[1]), Number(range[2])]
          : [range[3].codePointAt(0), range[4].codePointAt(0)];
        if (Math.abs(b - a) >= 64) throw new Unreadable("a brace range of more than 64 words");
        parts = Array.from({ length: Math.abs(b - a) + 1 }, (_, k) => a + (b >= a ? k : -k)).map(
          (n) => (num ? String(n) : String.fromCodePoint(n)),
        );
      }
      return parts.map((p) => `${head}${p}${tail}`);
    });
    if (words.length > 64) throw new Unreadable("a brace expansion of more than 64 words");
  }
  return words;
}

/**
 * @typedef {{ words: Word[], redirects: { op: string, target: Word }[], piped: boolean }} SimpleCommand
 */

/**
 * The simple commands of a token list: the words between operators, with their redirects, and whether the command
 * reads a pipe. A `case` statement's subject and patterns (`*)`, `a|b)`) are no commands; its branches are.
 * @param {Token[]} tokens
 * @returns {SimpleCommand[]}
 */
function simpleCommands(tokens) {
  /**
   * @type {SimpleCommand[]}
   */
  const out = [];
  let count = 0;
  /**
   * @type {SimpleCommand}
   */
  let cur = { words: [], redirects: [], piped: false };
  /**
   * @type {("subject" | "patterns" | "body")[]}
   */
  const cases = [];
  for (let k = 0; k < tokens.length; k++) {
    const t = tokens[k];
    const state = cases.at(-1);
    const bare = t.type === "word" && !t.word.quoted ? t.word.value : undefined;
    const atStart = cur.words.every((w) => !w.quoted && KEYWORDS.has(w.value));
    if (state === "subject" || state === "patterns") {
      if (bare === "in" && state === "subject") cases[cases.length - 1] = "patterns";
      else if (bare === "esac" && state === "patterns") cases.pop();
      else if (t.type === "op" && t.value === ")" && state === "patterns")
        cases[cases.length - 1] = "body";
      continue;
    }
    if (atStart && (bare === "case" || (bare === "esac" && state === "body"))) {
      if (bare === "case") cases.push("subject");
      else cases.pop();
      continue;
    }
    if (state === "body" && t.type === "op" && t.value === ";;") {
      if (cur.words.length > 0 || cur.redirects.length > 0) out.push(cur);
      cur = { words: [], redirects: [], piped: false };
      cases[cases.length - 1] = "patterns";
      continue;
    }
    if (t.type === "word") {
      const values = t.word.braces ? braceExpand(t.word.value) : [t.word.value];
      count += values.length;
      if (count > MAX_WORDS) throw new Unreadable(`more than ${MAX_WORDS} words`);
      for (const value of values) cur.words.push({ ...t.word, value });
    } else if (REDIRECTS.has(t.value)) {
      const target = tokens[k + 1];
      if (target?.type !== "word") throw new Unreadable(`a \`${t.value}\` without its target`);
      cur.redirects.push({ op: t.value, target: target.word });
      k++;
    } else {
      if (cur.words.length > 0 || cur.redirects.length > 0) out.push(cur);
      cur = { words: [], redirects: [], piped: t.value === "|" || t.value === "|&" };
    }
  }
  if (cur.words.length > 0 || cur.redirects.length > 0) out.push(cur);
  return out;
}

// ---- programs and wrappers -------------------------------------------------------------------------------------

/** Package names to the program they install. */
const PACKAGES = {
  "@stackra/cli": "stackra",
  "@stackra/runway": "runway",
  "@infisical/cli": "infisical",
  "@changesets/cli": "changeset",
  "eas-cli": "eas",
};

/**
 * The program a word names: its file name, lower-cased, without a version (`wrangler@3`) or a script extension,
 * a package name mapped to its program; null when the name is computed (a substitution, a variable or a glob).
 * zsh's `=git` is git; `[` and `[[` are the test builtins.
 * @param {Word} word
 * @returns {string | null}
 */
export function programName(word) {
  const v = word.value.replace(/^=(?=[^=])/, "");
  if (v === "[" || v === "[[") return v;
  if (v.includes(SUB)) return null;
  const pkg = /node_modules\/(@stackra\/(?:cli|runway))\//.exec(v)?.[1];
  if (pkg) return PACKAGES[pkg];
  const scoped = /^(@[^/@]+\/[^/@]+)/.exec(v)?.[1];
  if (scoped) return PACKAGES[scoped] ?? scoped.toLowerCase();
  const base = v.slice(v.lastIndexOf("/") + 1);
  if (base === "" || base.includes("$") || /[*?[\]{}]/.test(base)) return null;
  const name = base
    .replace(/(?<=.)@[^@]*$/, "")
    .replace(/\.(?:mjs|cjs|js|mts|cts|ts)$/i, "")
    .toLowerCase();
  return PACKAGES[name] ?? name;
}

/** A leading `NAME=value` (or `NAME+=`, `NAME[i]=`) word: an environment assignment, not the command name. */
const ASSIGN = /^[A-Za-z_]\w*(?:\[[^\]]*\])?\+?=/;
/** Shell keywords that may open a command; the guard skips them to reach the program the line runs. */
const KEYWORDS = new Set("! { } if then else elif fi do done while until esac coproc".split(" "));
/** The shells: one run by `find -exec` counts as a delete, since the script it runs is not read. */
const SHELLS = new Set(["sh", "bash", "zsh", "dash", "ksh", "ash", "mksh", "yash", "fish"]);
/** Database clients: running one marks the call as SQL, so a `DROP DATABASE` or `DROP SCHEMA` in it is denied. */
const SQL_CLIENTS = new Set(
  "psql mysql mariadb sqlite3 sqlcmd mongosh mongo pgcli mycli litecli duckdb clickhouse-client cockroach".split(
    " ",
  ),
);

/**
 * @typedef {{ argv: Word[], name: string, args: string[], assigns: string[], cmd: SimpleCommand,
 *   fromStdin: boolean }} Invocation
 * @typedef {{ cwd: string, home: string, unattended: boolean, hits: Decision[], sql: boolean,
 *   scripts?: Record<string, string>, dirs: string[], lost: boolean, pkgWrite?: boolean, pkgRun?: boolean,
 *   text?: string, spent?: number }} Context
 *   `dirs` holds the call's folder and every folder a `cd` may have moved to; `lost` is a `cd` the guard cannot place;
 *   `pkgWrite` and `pkgRun` are a write of package.json and a package manager's run in the same call; `spent`
 *   counts the path checks against MAX_PATHS.
 */

/** The index of the first word at or after `from` that is not an option, `valued` options skipping their value. */
function operand(argv, from, valued = new Set()) {
  let k = from;
  while (k < argv.length) {
    const v = argv[k].value;
    if (v === "--") return k + 1;
    if (!v.startsWith("-") || v === "-") return k;
    k += valued.has(v) ? 2 : 1;
  }
  return k;
}

/** The value of option `flags` (`-c x`, `--command=x`), or undefined. */
function optionValue(argv, flags) {
  for (let k = 1; k < argv.length; k++) {
    const v = argv[k].value;
    if (v === "--") return undefined;
    for (const f of flags) {
      if (v === f) return argv[k + 1];
      if (f.startsWith("--") && v.startsWith(`${f}=`))
        return { ...argv[k], value: v.slice(f.length + 1) };
    }
  }
  return undefined;
}

/** A package manager's root script, read from the call folder's package.json. */
function packageScript(ctx, name) {
  if (ctx.scripts === undefined) {
    try {
      const pkg = JSON.parse(readFileSync(join(ctx.cwd, "package.json"), "utf8"));
      ctx.scripts = pkg && typeof pkg.scripts === "object" && pkg.scripts ? pkg.scripts : {};
    } catch {
      ctx.scripts = {};
    }
  }
  const text = ctx.scripts[name];
  return typeof text === "string" ? text : undefined;
}

/** The xargs options whose value is the next word, so that word is not taken for the program xargs runs. */
const XARGS_VALUED = new Set(
  "-I -L -n -P -s -d -E -a --max-args --max-procs --delimiter --arg-file --max-lines --max-chars --eof".split(
    " ",
  ),
);

/**
 * The words of a command `xargs` or `find -exec` runs, a word holding the placeholder (`{}`) marked as computed and
 * found: its value comes from the input, and the program's own rules (or find's) decide on it.
 * @param {Word[]} words
 * @param {string} placeholder
 */
const fromInput = (words, placeholder) =>
  words.map((w) =>
    w.value.includes(placeholder)
      ? { ...w, value: w.value.replaceAll(placeholder, SUB), dynamic: true, found: true }
      : w,
  );

/** pnpm's own commands; any other first word is a script or, failing that, a binary pnpm runs. */
const PNPM_BUILTINS = new Set(
  "add audit bin cache config c dedupe env fetch help import init install i install-test it licenses link ln list ls outdated pack patch patch-commit patch-remove prune publish rebuild rb remove rm un uninstall root server setup store unlink update up upgrade why approve-builds doctor self-update create deploy catalog sbom".split(
    " ",
  ),
);
/** pnpm's and npm's options before the command whose value is the next word. */
const PNPM_VALUED = new Set(
  "-C --dir -F --filter --filter-prod --workspace-dir --reporter --loglevel --workspace-concurrency --resume-from --test-pattern --changed-files-ignore-pattern".split(
    " ",
  ),
);
/** The same for npm's options before its command. */
const NPM_VALUED = new Set(["--prefix", "-w", "--workspace", "--loglevel", "-C"]);

/**
 * How a wrapper runs another command: the index of that command's first word in `inv.argv`, or null when it runs
 * none the guard can follow as words (it may still have read a script through `analyse`).
 * @type {Record<string, (inv: Invocation, ctx: Context, depth: number, run: (argv: Word[], fromStdin?: boolean) => void) => number | null>}
 */
const WRAPPERS = {
  env(inv, ctx, depth) {
    const a = inv.argv;
    let k = 1;
    for (; k < a.length; k++) {
      const v = a[k].value;
      const split =
        v === "-S" ||
        v === "--split-string" ||
        v.startsWith("--split-string=") ||
        /^-[a-zA-Z]*S/.test(v);
      if (split) {
        const text = v.startsWith("--split-string=")
          ? v.slice("--split-string=".length)
          : (/^-[a-zA-Z]*S(.+)$/.exec(v)?.[1] ?? a[k + 1]?.value);
        if (text === undefined || text.includes(SUB)) ctx.hits.push(deny(WHY.computed));
        else analyse(text, ctx, depth + 1);
        return null;
      }
      if (["-u", "--unset", "-C", "--chdir", "-P"].includes(v)) k++;
      else if (v === "--") {
        k++;
        break;
      } else if (!v.startsWith("-") || v === "-") break;
    }
    let m = k;
    while (m < a.length && ASSIGN.test(a[m].value)) m++;
    if (m >= a.length) {
      ctx.hits.push(deny(WHY.printsEnv));
      return null;
    }
    return k;
  },
  command: (inv) => (inv.args.some((a) => /^-[a-zA-Z]*[vV]/.test(a)) ? null : operand(inv.argv, 1)),
  timeout(inv) {
    const k = operand(inv.argv, 1, new Set(["-s", "-k", "--signal", "--kill-after"]));
    return k + 1 < inv.argv.length ? k + 1 : null;
  },
  xargs(inv, ctx, _depth, run) {
    const k = operand(inv.argv, 1, XARGS_VALUED);
    const repl = optionValue(inv.argv, ["-I", "--replace"])?.value;
    if (k < inv.argv.length && writes(inv.argv.slice(k)))
      ctx.hits.push(deny(WHY.fedWriter("`xargs`")));
    if (k < inv.argv.length) run(fromInput(inv.argv.slice(k), repl ?? "\u0000"), true);
    return null;
  },
  parallel(inv, ctx, _depth, run) {
    const k = operand(
      inv.argv,
      1,
      new Set(["-j", "--jobs", "-N", "--max-args", "-S", "--sshlogin"]),
    );
    const end = inv.argv.findIndex((w, j) => j >= k && /^:::+\+?$|^::::$/.test(w.value));
    const words = inv.argv.slice(k, end < 0 ? undefined : end);
    if (words.length > 0 && writes(words)) ctx.hits.push(deny(WHY.fedWriter("`parallel`")));
    if (words.length > 0) run(fromInput(words, "{}"), true);
    return null;
  },
  watch(inv, ctx, depth) {
    const k = operand(inv.argv, 1, new Set(["-n", "--interval", "-q", "--equexit"]));
    const exact = inv.args.some((a) => a === "-x" || a === "--exec");
    if (exact) return k < inv.argv.length ? k : null;
    const text = inv.argv
      .slice(k)
      .map((w) => w.value)
      .join(" ");
    if (text.includes(SUB)) ctx.hits.push(deny(WHY.computed));
    else if (text) analyse(text, ctx, depth + 1);
    return null;
  },
  flock(inv, ctx, depth) {
    const command = optionValue(inv.argv, ["-c", "--command"]);
    if (command) {
      analyse(command.value, ctx, depth + 1);
      return null;
    }
    const k = operand(inv.argv, 1, new Set(["-w", "--timeout", "-E", "--conflict-exit-code"]));
    return k + 1 < inv.argv.length ? k + 1 : null;
  },
  script(inv, ctx, depth) {
    const command = optionValue(inv.argv, ["-c", "--command"]);
    if (command) {
      analyse(command.value, ctx, depth + 1);
      return null;
    }
    const k = operand(inv.argv, 1, new Set(["-t", "-T", "-I", "-O", "-B", "-E", "-m"]));
    return k + 1 < inv.argv.length ? k + 1 : null;
  },
  npx(inv, ctx, depth) {
    if (ctx.unattended) ctx.hits.push(deny(WHY.unattended));
    return runner(inv.argv, ctx, depth);
  },
  npm(inv, ctx, depth) {
    const k = operand(inv.argv, 1, NPM_VALUED);
    const sub = inv.argv[k]?.value;
    if (sub === "exec" || sub === "x") {
      if (ctx.unattended) ctx.hits.push(deny(WHY.unattended));
      return runner(inv.argv.slice(k), ctx, depth, k);
    }
    if (sub === "run" || sub === "run-script" || sub === "rum" || sub === "urn") {
      const at = operand(inv.argv, k + 1);
      followScript(inv.argv[at]?.value, ctx, depth, inv.argv.slice(at + 1));
      return null;
    }
    if (sub === "test" || sub === "t" || sub === "start" || sub === "stop" || sub === "restart")
      followScript(sub === "t" ? "test" : sub, ctx, depth, inv.argv.slice(k + 1));
    return null;
  },
  pnpm(inv, ctx, depth) {
    const a = inv.argv;
    const k = operand(a, 1, PNPM_VALUED);
    const sub = a[k]?.value;
    if (sub === undefined) return null;
    if (sub === "exec" || sub === "dlx") {
      if (ctx.unattended && sub === "dlx") ctx.hits.push(deny(WHY.unattended));
      const j = operand(a, k + 1, new Set(["--package", "--filter", "--resume-from"]));
      // `-c` (shell mode) before or after `exec`: the rest is shell text.
      if (
        [...a.slice(1, k), ...a.slice(k + 1, j)].some((w) => /^(?:-c|--shell-mode)$/.test(w.value))
      ) {
        const text = a
          .slice(j)
          .map((w) => w.value)
          .join(" ");
        if (text.includes(SUB)) ctx.hits.push(deny(WHY.computed));
        else if (text) analyse(text, ctx, depth + 1);
        return null;
      }
      return j < a.length ? j : null;
    }
    if (sub === "run" || sub === "run-script") {
      const at = operand(a, k + 1, PNPM_VALUED);
      followScript(a[at]?.value, ctx, depth, a.slice(at + 1));
      return null;
    }
    if (sub === "test" || sub === "t" || sub === "start") {
      followScript(sub === "t" ? "test" : sub, ctx, depth, a.slice(k + 1));
      return null;
    }
    if (PNPM_BUILTINS.has(sub)) return null;
    // A script of that name runs, with the words after it; without one, pnpm runs the binary
    // (`pnpm stackra deploy`). Both are read.
    followScript(sub, ctx, depth, a.slice(k + 1));
    return k;
  },
  yarn(inv, ctx, depth) {
    const a = inv.argv;
    const k = operand(a, 1, new Set(["--cwd"]));
    const sub = a[k]?.value;
    if (
      sub === undefined ||
      "add install remove up upgrade why info init config cache publish npm set workspaces constraints dedupe pack plugin version"
        .split(" ")
        .includes(sub)
    )
      return null;
    if (sub === "dlx" || sub === "exec") {
      if (ctx.unattended && sub === "dlx") ctx.hits.push(deny(WHY.unattended));
      const j = operand(a, k + 1, new Set(["-p", "--package"]));
      return j < a.length ? j : null;
    }
    if (sub === "run") {
      followScript(a[operand(a, k + 1)]?.value, ctx, depth);
      return null;
    }
    followScript(sub, ctx, depth);
    return k;
  },
  bun(inv, ctx, depth) {
    const a = inv.argv;
    const k = operand(a, 1, new Set(["--cwd", "-c", "--config"]));
    const sub = a[k]?.value;
    if (sub === "x") {
      if (ctx.unattended) ctx.hits.push(deny(WHY.unattended));
      return runner(a.slice(k), ctx, depth, k);
    }
    if (sub === "run") {
      const name = a[operand(a, k + 1)]?.value;
      followScript(name, ctx, depth);
      return null;
    }
    return null;
  },
  corepack: (inv) => {
    const k = operand(inv.argv, 1);
    return ["pnpm", "npm", "yarn", "npx", "pnpx"].includes(inv.argv[k]?.value ?? "") ? k : null;
  },
  mise(inv, ctx, depth) {
    const a = inv.argv;
    const k = operand(
      a,
      1,
      new Set(["-C", "--cd", "-E", "--env", "-j", "--jobs", "-P", "--profile"]),
    );
    const sub = a[k]?.value;
    if (sub !== "exec" && sub !== "x") return null;
    const command = optionValue(a.slice(k), ["-c", "--command"]);
    if (command) {
      analyse(command.value, ctx, depth + 1);
      return null;
    }
    const dash = a.findIndex((w, j) => j > k && w.value === "--");
    return dash > 0 && dash + 1 < a.length ? dash + 1 : null;
  },
  node(inv, ctx, depth) {
    const a = inv.argv;
    const run = optionValue(a, ["--run"]);
    if (run) {
      followScript(run.value, ctx, depth);
      return null;
    }
    // Code from an option, or test files and syntax checks: no program to follow.
    if (inv.args.some((x) => /^(?:-e|--eval|-p|--print|--test|-c|--check)(?:=|$)/.test(x)))
      return null;
    const k = operand(a, 1, NODE_VALUED);
    // The script runs as the program it names (`node …/runway.mjs promote`); a glob or a computed path names none.
    return k < a.length && programName(a[k]) !== null ? k : null;
  },
  find(inv, ctx, _depth, run) {
    const a = inv.argv;
    let s = 1;
    while (s < a.length && /^-(?:[HLP]|O\d)$/.test(a[s].value)) s++;
    let e = s;
    while (e < a.length && !/^[-(!]/.test(a[e].value)) e++;
    /**
     * @type {{ test: string, value: string }[]}
     */
    const patterns = [];
    let deletes = false;
    let execs = false;
    for (let k = e; k < a.length; k++) {
      const v = a[k].value;
      if (/^-i?(?:name|path|wholename|regex)$/.test(v) && k + 1 < a.length)
        patterns.push({ test: v, value: a[++k].value });
      else if (v === "-delete") deletes = true;
      else if (/^-(?:exec|execdir|ok|okdir)$/.test(v)) {
        let end = k + 1;
        while (end < a.length && a[end].value !== ";" && a[end].value !== "+") end++;
        const inner = fromInput(a.slice(k + 1, end), "{}");
        const program = inner[0] ? programName(inner[0]) : null;
        execs = true;
        if (program !== null && writes(a.slice(k + 1, end)))
          ctx.hits.push(deny(WHY.fedWriter(`\`find ${v}\``)));
        if (program === null || SHELLS.has(program)) deletes = true;
        run(inner);
        k = end;
      }
    }
    // The names find hands a program or deletes: a secret file's or the inbox's name is refused there.
    for (const { value } of execs || deletes ? patterns : []) {
      if (INBOX.test(value)) ctx.hits.push(deny(WHY.inbox));
      if (isSecretPath(value, ctx.home)) ctx.hits.push(deny(WHY.secretFile(value)));
    }
    if (deletes) findDeletes(a.slice(s, e), patterns, ctx);
    return null;
  },
  trap(inv, ctx, depth) {
    const k = operand(inv.argv, 1);
    const text = inv.argv[k];
    if (text && k + 1 < inv.argv.length) {
      if (text.value.includes(SUB)) ctx.hits.push(deny(WHY.computed));
      else analyse(text.value, ctx, depth + 1);
    }
    return null;
  },
  cd(inv, ctx) {
    const w = inv.argv[operand(inv.argv, 1)];
    const to = (w?.value ?? "~").replace(/^(?:~|\$HOME|\$\{HOME\})(?=\/|$)/, ctx.home);
    if (to === "-" || to.includes(SUB) || to.includes("$")) ctx.lost = true;
    else ctx.dirs = [...new Set(ctx.dirs.flatMap((d) => [d, posix.resolve(d, to)]))].slice(0, 16);
    return null;
  },
  eval(inv, ctx, depth) {
    const text = inv.argv
      .slice(1)
      .map((w) => w.value)
      .join(" ");
    if (text.includes(SUB) || inv.argv.slice(1).some((w) => w.expansions.length > 0))
      ctx.hits.push(deny(WHY.computed));
    else analyse(text, ctx, depth + 1);
    return null;
  },
  source(inv, ctx) {
    const file = inv.argv[1];
    if (!file || file.value.includes(SUB) || ["/dev/stdin", "-", "/dev/fd/0"].includes(file.value))
      ctx.hits.push(deny(WHY.opaque));
    return null;
  },
  alias(inv, ctx, depth) {
    for (const w of inv.argv.slice(1)) {
      const at = w.value.indexOf("=");
      if (at > 0) analyse(w.value.slice(at + 1), ctx, depth + 1);
    }
    return null;
  },
};
WRAPPERS["."] = WRAPPERS.source;
WRAPPERS.pnpx = WRAPPERS.bunx = WRAPPERS.npx;
// Wrappers that run the command after their options: each with the options that take a value.
for (const [names, valued] of [
  ["builtin nohup setsid chronic unbuffer", ""],
  ["exec", "-a"],
  ["ssh-agent", "-a -E -P -t"],
  ["time", "-f -o --format --output"],
  ["nice", "-n --adjustment"],
  ["ionice", "-c -n -p -P -u --class --classdata"],
  ["stdbuf", "-i -o -e --input --output --error"],
  ["caffeinate", "-t -w"],
  ["arch", "-arch"],
  ["sudo", "-u -g -h -p -C -T -r -t -D -U -R"],
  ["doas", "-u -C"],
  ["tsx", "--tsconfig --import --require"],
  ["ts-node", "-P --project -r --require"],
]) {
  const options = new Set(valued.split(" "));
  for (const name of names.split(" ")) WRAPPERS[name] = (inv) => operand(inv.argv, 1, options);
}
WRAPPERS.pushd = WRAPPERS.cd;

/** Programs that delete, move or write the files they are given (the stream editors only in place). */
const WRITERS = new Set(
  "rm rmdir unlink shred tee truncate touch chmod chown chgrp chflags mv patch cp gcp install ln rsync scp ditto dd sed gsed perl ruby awk gawk yq sponge ex vi vim nvim view nano pico emacs ed mg tar bsdtar gtar unzip".split(
    " ",
  ),
);
/** Editors and stream writers: every path they are given, in an operand or a `-c` command, may be written. */
const FILE_EDITORS = new Set("sponge ex vi vim nvim view nano pico emacs ed mg".split(" "));
/** Programs that only read the files they are given (a stream editor only without its in-place flag). */
const READERS = new Set(
  "cat less more head tail grep egrep fgrep rg ag ack ls stat file wc diff cmp comm jq gojq jaq bat tree du realpath readlink basename dirname md5 md5sum shasum sha1sum sha256sum b2sum cksum test [ [[ echo printf code cursor subl open xxd hexdump od strings nl column cut uniq fold type which".split(
    " ",
  ),
);
/** git commands that only read or record the paths they are given (`rm`, `mv`, `checkout`, `restore`: gitRules). */
const GIT_READS = new Set(
  "status log diff show add commit blame grep ls-files ls-tree rev-parse check-ignore check-attr cat-file shortlog describe whatchanged annotate difftool rm mv checkout restore".split(
    " ",
  ),
);

/** True when a stream editor's or archiver's flags make it write in place or extract. */
function inPlace(name, args) {
  if (["sed", "gsed", "perl", "ruby"].includes(name))
    return args.some((a) => /^-[a-zA-Z]*i/.test(a) || a.startsWith("--in-place"));
  if (name === "awk" || name === "gawk")
    return args.some((a, j) => a === "--inplace" || (a === "-i" && args[j + 1] === "inplace"));
  if (name === "yq") return args.some((a) => /^-[a-zA-Z]*i/.test(a) || a === "--inplace");
  if (["tar", "bsdtar", "gtar"].includes(name)) return extracts(args);
  if (name === "unzip") return !args.some((a) => /^-[lvtZp]/.test(a));
  return true;
}

/**
 * True when tar's words extract (`xzf`, `-x`, `--extract`, `--get`).
 * @param {string[]} args
 */
const extracts = (args) =>
  args.some(
    (a, j) =>
      /^--(?:extract|get)$/.test(a) || /^-[a-zA-Z]*x/.test(a) || (j === 0 && /^[a-wyz]*x/.test(a)),
  );

/** True when the command `words` (a program and its words) deletes, moves or writes files. */
function writes(words) {
  const name = words[0] ? programName(words[0]) : null;
  if (name === null) return true;
  const args = words.slice(1).map((w) => w.value);
  if (name === "git")
    return ["rm", "mv", "checkout", "restore", "clean", "apply", "am"].includes(
      args.find((a) => !a.startsWith("-")) ?? "",
    );
  return WRITERS.has(name) && inPlace(name, args);
}
/** Paths a `find -path` or `-regex` pattern is tried against, under each start folder. */
const FIND_PROBES =
  ".claude/settings.json .agents/hooks/guard.mjs .opencode/plugins/guard/index.mjs .git/hooks/pre-commit .git/config".split(
    " ",
  );

/**
 * Counts `n` path checks against MAX_PATHS; past it the call is refused at once, before the work is done.
 * @param {Context} ctx
 * @param {number} n
 */
function spend(ctx, n) {
  ctx.spent = (ctx.spent ?? 0) + n;
  if (ctx.spent > MAX_PATHS) throw new Unreadable(`more than ${MAX_PATHS} paths to check`);
}

/**
 * The absolute paths an operand of a deleting, moving or writing command can name: from every folder a `cd` may
 * have left the shell in, each glob segment tried as every guarded name, each link resolved. A computed operand,
 * or a relative one after a `cd` the guard cannot place, is refused (and names nothing). `{}` from `find` or
 * `xargs -I` names nothing here: find's own check covers it.
 * @param {Word} word
 * @param {Context} ctx
 * @returns {string[]}
 */
function paths(word, ctx) {
  if (word.found) return [];
  spend(ctx, ctx.dirs.length);
  const e = word.value.replace(/^(?:~|\$HOME|\$\{HOME\})(?=\/|$)/, ctx.home);
  if (e.includes(SUB) || (word.dynamic && e.includes("$"))) {
    ctx.hits.push(deny(WHY.computedPath(word.value)));
    return [];
  }
  if (!e.startsWith("/") && ctx.lost) {
    ctx.hits.push(deny(WHY.unknownCd));
    return [];
  }
  return ctx.dirs.flatMap((dir) => {
    const abs = posix.resolve(dir, e);
    return GLOB.test(e) ? globPaths(abs, ctx.cwd) : [abs, real(abs)];
  });
}

/**
 * Refuses an operand that names a guarded file or (with `whole`, for a delete, move or link) folder or root; asks
 * for the tool configuration; notes a write of package.json. With `merge`, the operand is a folder the command
 * copies, syncs or extracts into, refused when it holds a guarded file.
 * @param {Word} word
 * @param {Context} ctx
 * @param {boolean | "merge"} whole
 */
function checkTarget(word, ctx, whole = false) {
  if (whole === true && word.value === "*") return void ctx.hits.push(deny(WHY.rmRoot("*")));
  if (basename(word.value) === "package.json") ctx.pkgWrite = true;
  for (const abs of paths(word, ctx)) {
    if (whole === "merge" && holds(abs, ctx))
      return void ctx.hits.push(deny(WHY.mergeInto(word.value)));
    const why = guarded(abs, word.value, { home: ctx.home, whole: whole === true, cwd: ctx.cwd });
    if (why) return void ctx.hits.push(deny(why));
    // A folder (`cp a.ts packages/node/`) is not a program.
    if (whole === false && !word.value.endsWith("/") && nodeProgram(abs))
      return void ctx.hits.push(deny(WHY.nodeBinary(word.value)));
    if (ENV_EXAMPLE.test(abs)) return void ctx.hits.push(deny(WHY.envExample(word.value)));
    const config = configured(abs, word.value);
    // A mise file written in a call whose text sets NODE_OPTIONS or a source script: refused, not asked.
    if (config && /mise|tool-versions/i.test(abs) && MISE_CODE.test(ctx.text ?? ""))
      return void ctx.hits.push(deny(WHY.nodeOptions));
    if (config) ctx.hits.push(ask(config));
  }
}

/**
 * `find … -delete` (or `-exec` of a shell or a computed program) from `starts`: refused in a guarded folder, and
 * above one (the project, home) unless every name pattern rules the guarded files out (`find . -name '*.tmp'
 * -delete` passes).
 */
function findDeletes(starts, patterns, ctx) {
  for (const w of starts.length > 0 ? starts : [plainWord(".")])
    for (const abs of paths(w, ctx)) {
      const inside = guarded(abs, w.value, { home: ctx.home, whole: true });
      if (!inside && ctx.cwd !== abs && !ctx.cwd.startsWith(`${abs}/`)) continue;
      const reaches =
        patterns.length === 0 ||
        patterns.some(({ test, value }) => {
          const fold = test.startsWith("-i") ? (s) => s.toLowerCase() : String;
          if (test.endsWith("name"))
            return [...GUARDED_NAMES, ...ROOT_NAMES].some((n) =>
              globMatch(fold(n), fold(value), true),
            );
          // A regular expression is never built from the agent's text: `-regex` is taken to reach them.
          if (test.endsWith("regex")) return true;
          return FIND_PROBES.some((p) =>
            globMatch(fold(`${w.value.replace(/\/$/, "")}/${p}`), fold(value), true),
          );
        });
      if (reaches) ctx.hits.push(deny(inside ?? WHY.findReaches(w.value)));
    }
}

/**
 * A runner (`npx`, `npm exec`, `bun x`) whose words start at index `at` of the invocation: its `-c` text is read;
 * otherwise the index of the command it runs.
 */
function runner(argv, ctx, depth, at = 0) {
  const command = optionValue(argv, ["-c", "--call"]);
  if (command) {
    analyse(command.value, ctx, depth + 1);
    return null;
  }
  const j = operand(argv, 1, new Set(["-p", "--package"]));
  return j < argv.length ? at + j : null;
}

/**
 * A word single-quoted for the shell, as followScript appends it to a package script.
 * @param {Word} w
 */
const quote = (w) => `'${w.value.replaceAll("'", "'\\''")}'`;

/**
 * Reads a package script by name, as the shell text it is, with the words the call adds after it (the package
 * manager appends them: `pnpm db:migrate --env production`).
 * @param {string | undefined} name
 * @param {Context} ctx
 * @param {number} depth
 * @param {Word[]} [extra]
 */
function followScript(name, ctx, depth, extra = []) {
  if (!name) return;
  const text = packageScript(ctx, name);
  if (text !== undefined) analyse([text, ...extra.map(quote)].join(" "), ctx, depth + 1);
}

/**
 * A shell: `-c <text>` is read; a here document or here string it reads as its script is read; a pipe, a script
 * named `/dev/stdin`, `-` or `/dev/fd/<n>`, or a script from a substitution (`bash <(…)`) is not.
 */
function shell(inv, ctx, depth) {
  const a = inv.argv;
  let k = 1;
  let command = false;
  let stdin = false;
  for (; k < a.length; k++) {
    const v = a[k].value;
    if (v === "--" || v === "-") {
      stdin ||= v === "-";
      k++;
      break;
    }
    if (/^[-+][a-zA-Z]+$/.test(v)) {
      if (v.startsWith("-") && v.includes("c")) command = true;
      if (v.startsWith("-") && v.includes("s")) stdin = true;
      if (v.includes("o")) k++;
    } else if (v.startsWith("--")) {
      if (v === "--rcfile" || v === "--init-file") k++;
    } else break;
  }
  if (command) {
    const text = a[k];
    if (text === undefined) throw new Unreadable("`-c` without its command");
    // A substitution's or `{}`'s output is a computed word in the text, refused where it decides what runs.
    analyse(text.value, ctx, depth + 1);
    return;
  }
  const script = stdin ? undefined : a[k];
  if (script && (script.value.includes(SUB) || script.dynamic))
    return void ctx.hits.push(deny(WHY.opaque));
  if (script && !/^(?:\/dev\/stdin|\/dev\/fd\/\d+|\/proc\/self\/fd\/\d+)$/.test(script.value))
    return; // a file: run, not read
  const doc = inv.cmd.redirects.find((r) => r.op === "<<" || r.op === "<<-" || r.op === "<<<");
  if (doc) {
    const text = doc.op === "<<<" ? doc.target.value : (doc.target.heredoc ?? "");
    if (text.includes(SUB)) ctx.hits.push(deny(WHY.opaque));
    else analyse(text, ctx, depth + 1);
  } else if (inv.cmd.piped || inv.fromStdin || inv.cmd.redirects.some((r) => r.op === "<"))
    ctx.hits.push(deny(WHY.opaque));
}

// ---- rules -----------------------------------------------------------------------------------------------------

/**
 * @param {string[]} args
 */
const positional = (args) => args.filter((a) => !a.startsWith("-"));
/**
 * True when `parts` appear among `words` in this order, other words (an option's value) allowed between.
 * @param {string[]} words
 * @param {string[]} parts
 */
const inOrder = (words, ...parts) => {
  let k = 0;
  for (const w of words) if (w === parts[k] && ++k === parts.length) return true;
  return false;
};
/**
 * @param {string[]} args
 * @param {string[]} flags
 */
const hasFlag = (args, flags) =>
  args.some((a) => flags.some((f) => a === f || a.startsWith(`${f}=`)));

/** git options before the subcommand whose value is the next word. */
const GIT_GLOBAL_VALUED = new Set(
  "-C -c --git-dir --work-tree --namespace --super-prefix --config-env --list-cmds --attr-source".split(
    " ",
  ),
);

/**
 * A git call: the configuration it overrides (`-c`, `--config-env`), whether it moves the exec path, its subcommand
 * and the words after it.
 * @param {string[]} args the words after `git`
 */
export function gitCall(args) {
  /**
   * @type {string[]}
   */
  const configs = [];
  let execPath = false;
  let i = 0;
  for (; i < args.length && args[i].startsWith("-"); i++) {
    const a = args[i];
    if (a === "--") {
      i++;
      break;
    }
    if (a === "-c" || a === "--config-env") configs.push(args[++i] ?? "");
    else if (a.startsWith("--config-env=")) configs.push(a.slice("--config-env=".length));
    else if (a.startsWith("-c") && a.length > 2) configs.push(a.slice(2));
    else if (a.startsWith("--exec-path=")) execPath = true;
    else if (GIT_GLOBAL_VALUED.has(a)) i++;
  }
  return { configs, execPath, sub: args[i]?.toLowerCase(), rest: args.slice(i + 1) };
}

/** Configuration keys an agent may set or pass with `-c`: display, identity and plain behaviour, nothing that runs. */
const SAFE_GIT_KEY =
  /^(?:user\.(?:name|email|signingkey)|color\..+|core\.(?:quotepath|autocrlf|safecrlf|abbrev|ignorecase|filemode|precomposeunicode|longpaths)|advice\..+|log\..+|format\.pretty|commit\.(?:gpgsign|verbose)|tag\.(?:gpgsign|sort)|init\.defaultbranch|column\..+|i18n\..+|diff\.(?:noprefix|mnemonicprefix|renames|algorithm|colormoved)|merge\.(?:conflictstyle|ff)|pull\.(?:rebase|ff)|push\.(?:default|autosetupremote)|rebase\.(?:autosquash|autostash|updaterefs)|rerere\.enabled|safe\.directory|status\..+|fetch\.prune|blame\..+|grep\..+|gc\.auto|maintenance\.auto)$/;
/** Environment variables that make git run a program, read another configuration or find other hooks. */
const GIT_ENV =
  /^(?:GIT_SSH|GIT_SSH_COMMAND|GIT_PROXY_COMMAND|GIT_ASKPASS|SSH_ASKPASS|GIT_EXEC_PATH|GIT_CONFIG\w*|GIT_EXTERNAL_DIFF|GIT_TEMPLATE_DIR|HOME|XDG_CONFIG_HOME|GIT_EDITOR|GIT_SEQUENCE_EDITOR|EDITOR|VISUAL|GIT_PAGER|PAGER)$/;
/** An editor or pager value that runs nothing else. */
const SAFE_VIEWER = /^(?:true|:|cat|less(?: -\w+)*|more|vi|vim|nano)?$/;
/** The editor and pager variables, which may name a SAFE_VIEWER without being refused as a git program. */
const EDITORS = new Set("GIT_EDITOR GIT_SEQUENCE_EDITOR EDITOR VISUAL GIT_PAGER PAGER".split(" "));

/** The git commands that reach a remote (`maintenance` prefetches, `scalar` clones): denied, as `git push` is. */
const NETWORK_GIT = new Set(
  "fetch pull clone ls-remote send-pack receive-pack fetch-pack upload-pack upload-archive subtree http-push http-fetch svn maintenance scalar".split(
    " ",
  ),
);
/** The git commands that run the git hooks, where `--no-verify` or a hooks path override skips them. */
const HOOKED = new Set("commit merge push pull rebase am cherry-pick revert".split(" "));
/** The options of `git commit` whose value is the next word (a message, a file, an author). */
const COMMIT_VALUED = new Set(
  "-m -F -C -c -t --message --file --author --date --cleanup --trailer --reuse-message --reedit-message --fixup --squash --template".split(
    " ",
  ),
);
/** The options of a hooked git command whose value is the next word (a message, a strategy, an exec line). */
const HOOKED_VALUED = new Set([
  ...COMMIT_VALUED,
  ..."-s --strategy -X --strategy-option --onto -x --exec -S --gpg-sign --into-name".split(" "),
]);
/** git commands whose first operand chooses what they do (`git stash pop`, `git remote update`). */
const GIT_VERBS = new Set(
  "submodule remote stash config lfs bisect worktree notes reflog maintenance credential".split(
    " ",
  ),
);
/** The programs whose words decide a push, a deploy, a secret or a hook skip: a computed word there is refused. */
const GUARDED = new Set("git stackra runway wrangler encore infisical eas lefthook".split(" "));
/**
 * A word whose value the guard does not see: a variable, a substitution, `{}` from input, or an unquoted glob.
 * @param {Word} w
 */
const computedWord = (w) => w.dynamic || w.value.includes(SUB) || (!w.quoted && GLOB.test(w.value));

/**
 * True when a guarded program's call has a computed word where it chooses what runs: for git, a global option,
 * `-c` value, the subcommand, an option of a hooked command or a verb (`stash pop`); for the others, any word.
 * @param {string} name
 * @param {Word[]} words the words after the program
 */
function computedCall(name, words) {
  if (name !== "git") return words.some(computedWord);
  let i = 0;
  for (; i < words.length; i++) {
    const v = words[i].value;
    if (computedWord(words[i])) return true;
    if (!v.startsWith("-")) break;
    if (GIT_GLOBAL_VALUED.has(v) && ++i < words.length && /^(?:-c|--config-env)$/.test(v))
      if (computedWord(words[i])) return true;
  }
  const sub = words[i]?.value;
  if (sub === undefined) return false;
  const rest = words.slice(i + 1);
  const end = rest.findIndex((w) => w.value === "--");
  const options = end < 0 ? rest : rest.slice(0, end);
  if (HOOKED.has(sub))
    return options.some(
      (w, j) => computedWord(w) && !HOOKED_VALUED.has(options[j - 1]?.value ?? ""),
    );
  return (
    GIT_VERBS.has(sub) &&
    computedWord(options.find((w) => !w.value.startsWith("-")) ?? plainWord(""))
  );
}

/**
 * True when an assignment turns lefthook off or narrows it: `LEFTHOOK=` other than 1, true, on or yes, `LEFTHOOK_EXCLUDE=`.
 * @param {string} a
 */
const skipsLefthook = (a) =>
  a.startsWith("LEFTHOOK_EXCLUDE=") ||
  (a.startsWith("LEFTHOOK=") && !/^LEFTHOOK=(?:1|true|on|yes)$/i.test(a));

/** A git command that discards uncommitted work, as the old guard read it. */
function discards(sub, rest) {
  /**
   * @param {RegExp} re
   */
  const has = (re) => rest.some((a) => re.test(a));
  const tree = has(/^(?:\.\/?|:\/)$/);
  if (sub === "reset") return has(/^--(?:hard|merge|keep)$/);
  if (sub === "checkout") return tree || has(/^(?:-[a-zA-Z]*f[a-zA-Z]*|--force)$/);
  if (sub === "restore")
    return (
      tree &&
      (!has(/^(?:--staged|-[a-zA-Z]*S[a-zA-Z]*)$/) || has(/^(?:--worktree|-[a-zA-Z]*W[a-zA-Z]*)$/))
    );
  if (sub === "switch") return has(/^(?:-[a-zA-Z]*f[a-zA-Z]*|--force|--discard-changes)$/);
  return false;
}

/** How a git call skips the hooks, or undefined. */
function hookSkip(configs, sub, rest) {
  if (configs.some((c) => /^core\.hookspath(?:=|$)/i.test(c))) return "overriding `core.hooksPath`";
  if (!HOOKED.has(sub)) return undefined;
  for (let j = 0; j < rest.length && rest[j] !== "--"; j++) {
    const x = rest[j];
    if (x.startsWith("--no-ver") && "--no-verify".startsWith(x))
      return `\`git ${sub} --no-verify\``;
    if (sub !== "commit") continue;
    if (COMMIT_VALUED.has(x)) j++;
    else if (/^-[^-]/.test(x))
      for (const c of x.slice(1)) {
        if (c === "n") return "`git commit -n`";
        if ("mFCctSu".includes(c)) break; // the rest of the cluster is this option's value
      }
  }
  return undefined;
}

/** The key a `git config` call writes, or undefined for a read, an unset or an edit. */
function configWrite(rest) {
  const reads =
    "--get --get-all --get-regexp --get-urlmatch --list -l --unset --unset-all --remove-section --rename-section -e --edit --get-color --get-colorbool".split(
      " ",
    );
  if (rest.some((x) => reads.includes(x))) return undefined;
  const valued = new Set(["-f", "--file", "--blob", "--type", "--default", "--comment", "--value"]);
  /**
   * @type {string[]}
   */
  const words = [];
  for (let j = 0; j < rest.length; j++) {
    if (valued.has(rest[j])) j++;
    else if (!rest[j].startsWith("-")) words.push(rest[j]);
  }
  if (["get", "list", "unset", "remove-section", "rename-section", "edit"].includes(words[0] ?? ""))
    return undefined;
  if (words[0] === "set") return words.length >= 3 ? words[1] : undefined;
  return words.length >= 2 ? words[0] : undefined;
}

/**
 * The git rules for one call.
 * @param {Invocation} inv
 * @param {string[]} args the words after `git`
 * @param {Context} ctx
 * @param {number} depth
 * @param {(argv: Word[]) => void} run
 */
function gitRules(inv, args, ctx, depth, run) {
  const add = (d) => ctx.hits.push(d);
  for (const a of inv.assigns) {
    const [key, ...value] = a.split("=");
    if (GIT_ENV.test(key) && !(EDITORS.has(key) && SAFE_VIEWER.test(value.join("="))))
      add(deny(WHY.gitProgram(`${key}=`)));
  }
  const { configs, execPath, sub, rest } = gitCall(args);
  if (execPath) add(deny(WHY.gitProgram("--exec-path=")));
  for (const c of configs) {
    const key = c.split("=")[0].toLowerCase();
    const viewer = key === "core.pager" && SAFE_VIEWER.test(c.slice(key.length + 1));
    if (key !== "core.hookspath" && !viewer && !SAFE_GIT_KEY.test(key))
      add(deny(WHY.gitProgram(`-c ${key}`)));
  }
  const skip = hookSkip(configs, sub, rest);
  if (skip) add(deny(WHY.hooksSkip(skip)));
  if (sub === undefined) {
    if (inv.fromStdin) add(deny(WHY.opaque));
    return;
  }
  const words = positional(rest);
  if (sub === "push") add(deny(WHY.push));
  else if (
    NETWORK_GIT.has(sub) ||
    sub.startsWith("credential") ||
    sub.startsWith("remote-") ||
    (sub === "remote" && words[0] === "update") ||
    (sub === "archive" && hasFlag(rest, ["--remote"])) ||
    (sub === "submodule" && ["add", "update", "foreach", "sync"].includes(words[0] ?? "")) ||
    (sub === "lfs" && ["push", "fetch", "pull", "clone"].includes(words[0] ?? ""))
  )
    add(deny(WHY.networkGit));
  if (discards(sub, rest)) add(ask(WHY.discard));
  if (sub === "stash") {
    const [verb, ...more] = words;
    if (["pop", "clear", "branch"].includes(verb ?? "")) add(deny(WHY.stash(verb)));
    if (["apply", "drop"].includes(verb ?? "") && more.length === 0) add(deny(WHY.stash(verb)));
  }
  if (sub === "config") {
    const key = configWrite(rest);
    if (key !== undefined && /^core\.hookspath$/i.test(key))
      add(deny(WHY.hooksSkip("setting `core.hooksPath`")));
    else if (key !== undefined && !SAFE_GIT_KEY.test(key.toLowerCase()))
      add(deny(WHY.gitConfig(key)));
  }
  if (sub === "tag" && words.some((w) => /^[^@\s][^\s]*@\d/.test(w) || /^@[^/]+\/[^@]+@\d/.test(w)))
    add(deny(WHY.releaseTag));
  if (sub === "clean" && rest.some((x) => x === "--force" || /^-[a-zA-Z]*f/.test(x)))
    add(ask(WHY.gitClean));
  if (sub === "rebase")
    for (let j = 0; j < rest.length; j++) {
      const x = rest[j];
      if ((x === "-x" || x === "--exec") && rest[j + 1] !== undefined)
        analyse(rest[++j], ctx, depth + 1);
      else if (x.startsWith("--exec=")) analyse(x.slice("--exec=".length), ctx, depth + 1);
      else if (/^-x./.test(x)) analyse(x.slice(2), ctx, depth + 1);
    }
  if (sub === "bisect" && words[0] === "run") {
    const at = inv.argv.findIndex((w, j) => j > 0 && w.value === "run");
    if (at > 0) run(inv.argv.slice(at + 1));
  }
  if (["rm", "mv", "checkout", "restore"].includes(sub)) {
    const moves = sub === "rm" || sub === "mv";
    const at = inv.argv.findIndex((w, j) => j > 0 && w.value === sub);
    for (const w of inv.argv.slice(at + 1)) {
      if (w.value.startsWith("-") || (!moves && computedWord(w))) continue;
      if (!moves && PROTECTED_DIR.test(w.value.replace(/\/$/, "")))
        add(deny(WHY.protectedFile(w.value)));
      checkTarget(w, ctx, moves);
    }
  }
}

/**
 * A deploy verb among the words (`deploy`, `promote`; runway's `rollback`, `secrets sync` and `env sync`; stackra's
 * `runway …`), unless a standalone `--dry-run` comes before `--` and after no option it could be the value of.
 */
function startsDeploy(args, runway) {
  const end = args.indexOf("--");
  const own = end < 0 ? args : args.slice(0, end);
  const at = own.indexOf("--dry-run");
  const dry =
    at >= 0 &&
    !/^--[^=]+$/.test(own[at - 1] ?? "") &&
    !own.some((a) => /^--(?:dry-run=|no-dry-run$)/.test(a));
  if (dry) return undefined;
  const words = positional(args);
  if (!runway && words.includes("runway"))
    return startsDeploy(args.slice(args.indexOf("runway") + 1), true);
  const hit = words.find((w) => w === "deploy" || w === "promote" || (runway && w === "rollback"));
  if (hit) return hit;
  const sync = runway
    ? words.findIndex((w, j) => w === "sync" && ["secrets", "env"].includes(words[j - 1]))
    : -1;
  return sync > 0 ? `${words[sync - 1]} sync` : undefined;
}

/** The value-bearing options of a few programs: their values are text (a message, a pattern, code), not paths. */
function proseIndexes(inv) {
  const { name, argv } = inv;
  /**
   * @type {Set<number>}
   */
  const prose = new Set();
  if (["echo", "printf", ":", "true", "false", "test", "[", "[["].includes(name)) {
    for (let k = 1; k < argv.length; k++) prose.add(k);
    return prose;
  }
  // `git grep`'s pattern is text, like grep's.
  const grep = name === "git" ? argv.findIndex((w, k) => k > 0 && w.value === "grep") : -1;
  if (grep > 0) {
    argv.forEach((w, k) => k > grep && w.value === "-e" && prose.add(k + 1));
    const k = operand(
      argv,
      grep + 1,
      new Set(["-A", "-B", "-C", "-m", "--max-depth", "--max-count"]),
    );
    if (!argv.some((w) => /^-[ef]$/.test(w.value)) && k < argv.length) prose.add(k);
  }
  const valued =
    {
      git: "-m --message --grep -S -G --author --committer --format --pretty".split(" "),
      grep: ["-e", "--regexp"],
      rg: ["-e", "--regexp"],
      sed: ["-e", "--expression"],
      node: ["-e", "--eval", "-p", "--print"],
      bun: ["-e", "--eval", "-p", "--print"],
      deno: ["--eval"],
      python: ["-c"],
      python3: ["-c"],
      ruby: ["-e"],
      perl: ["-e", "-E"],
    }[name] ?? [];
  let explicit = false;
  for (let k = 1; k < argv.length; k++) {
    const v = argv[k].value;
    if (valued.includes(v)) {
      prose.add(k + 1);
      explicit = true;
      k++;
    } else if (valued.some((f) => f.startsWith("--") && v.startsWith(`${f}=`))) prose.add(k);
  }
  // The pattern or the program text is the first operand when no option gave it.
  if (
    ["grep", "egrep", "fgrep", "rg", "ag", "ack", "jq", "awk", "gawk", "sed"].includes(name) &&
    !explicit &&
    !inv.args.some((a) => a === "-f" || a === "--file")
  ) {
    const k = operand(
      argv,
      1,
      new Set("-A -B -C -m --max-count -g --glob -t --type -F -v --arg --argjson".split(" ")),
    );
    if (k < argv.length) prose.add(k);
  }
  return prose;
}

/**
 * The words that only name a file, whose contents nothing reads: `ls` and `stat` operands, `git check-ignore`
 * paths, find's start folders and name patterns (find's own check covers `-exec` and `-delete`).
 */
function nameIndexes(inv) {
  const { name, argv } = inv;
  const all =
    ["ls", "stat"].includes(name) || (name === "git" && inv.args.includes("check-ignore"));
  return new Set(
    argv.flatMap((w, k) =>
      k > 0 &&
      (all ||
        (name === "find" &&
          !w.value.startsWith("-") &&
          /^(?:-i?(?:name|path|wholename|regex))?$/.test(
            argv.slice(1, k).findLast((x) => x.value.startsWith("-"))?.value ?? "",
          )))
        ? [k]
        : [],
    ),
  );
}

/** The secret, inbox and environment checks on the words a command hands its program. */
function wordRules(inv, ctx) {
  const prose = proseIndexes(inv);
  const names = nameIndexes(inv);
  inv.argv.forEach((w, k) => {
    if (prose.has(k)) return;
    const v = w.value;
    if (INBOX.test(v)) ctx.hits.push(deny(WHY.inbox));
    if (/\/proc\/[^\s]*\/environ\b/.test(v)) ctx.hits.push(deny(WHY.procEnviron));
    if (/\bdns_records\b/.test(v)) ctx.hits.push(deny(WHY.productionData));
    if (/\/repos\/\S*\/dispatches\b/.test(v)) ctx.hits.push(deny(WHY.dispatch));
    if (/\b(?:approveDeployments|deployment_protection_rule)\b/.test(v))
      ctx.hits.push(deny(WHY.gate));
    if (/\bDROP\s+(?:DATABASE|SCHEMA)\b/i.test(v)) ctx.hits.push(deny(WHY.dropDatabase));
    for (const token of names.has(k) ? [] : [v, ...v.split(/[\s=:,;]+/)])
      if (token && isSecretPath(token, ctx.home)) ctx.hits.push(deny(WHY.secretFile(token)));
  });
  const sendsData =
    inv.args.some(
      (a) =>
        /^(?:-X|--request)=?(?:POST|PUT|PATCH|DELETE)$/i.test(a) ||
        /^-X(?:POST|PUT|PATCH|DELETE)$/i.test(a) ||
        /^(?:-d|--data.*|-F|-f|--field|--raw-field|--input|--json|--form)(?:=|$)/.test(a),
    ) ||
    inv.args.some(
      (a, j) =>
        (a === "-X" || a === "--request") &&
        /^(?:POST|PUT|PATCH|DELETE)$/i.test(inv.args[j + 1] ?? ""),
    );
  const github = inv.args.some((a) => /\bapi\.github\.com\b|\/api\/v3\//.test(a));
  if (
    sendsData &&
    github &&
    inv.args.some((a) => /\bpending_deployments\b|\/(?:environments|rulesets|protection)\b/.test(a))
  )
    ctx.hits.push(deny(WHY.gate));
}

/**
 * The operands a writing command writes, and whether it removes, moves or links them whole (`rm`, `mv`, `ln`'s
 * source) or copies, syncs or extracts into them (`merge`), so the agent settings, the guard, the hook files, the
 * startup files, the roots and the folders that hold them are refused.
 * @returns {{ word: Word, whole: boolean | "merge" }[]}
 */
function writeTargets(inv) {
  const { name, argv, args } = inv;
  if (!WRITERS.has(name) || !inPlace(name, args)) return [];
  const prose = proseIndexes(inv);
  const ops = argv.filter(
    (w, k) => k > 0 && !prose.has(k) && w.value !== "" && !w.value.startsWith("-"),
  );
  /**
   * @type {(whole: boolean | "merge", words?: Word[]) => { word: Word, whole: boolean | "merge" }[]}
   */
  const all = (whole, words = ops) => words.map((word) => ({ word, whole }));
  if (["rm", "rmdir", "unlink", "shred"].includes(name)) return all(true);
  if (["tar", "bsdtar", "gtar", "unzip"].includes(name)) {
    const into = optionValue(argv, ["-C", "--directory", "-d"]);
    return all("merge", [into ?? plainWord(".")]);
  }
  if (["mv", "ln", "cp", "gcp", "install", "rsync", "scp", "ditto"].includes(name)) {
    // The sources of a move or a link go whole; the destination, and each source's name in it, is written; a
    // recursive copy of a folder's contents (`x/`, `x/.`, ditto) goes into the destination, refused when that
    // holds a guarded file, and a recursive copy or a move may not land on a guarded folder's name.
    const t = optionValue(argv, ["-t", "--target-directory"]);
    const dest = t ?? ops.at(-1);
    const sources = ops.filter((w) => w !== dest && w !== t);
    if (!dest) return [];
    const recursive =
      name === "ditto" ||
      args.some((a) => /^-[a-zA-Z]*[rRa]/.test(a) || /^--(?:recursive|archive)$/.test(a));
    const contents = sources.filter((s) => name === "ditto" || /(?:^|\/)\.?$/.test(s.value));
    const into = sources
      .filter((s) => !contents.includes(s))
      .map((s) => ({ ...dest, value: `${dest.value.replace(/\/$/, "")}/${basename(s.value)}` }));
    const onto = recursive || name === "mv" || name === "ln";
    return [
      ...all(true, name === "mv" || name === "ln" ? sources : []),
      ...all(false, [dest, ...into]),
      ...(recursive && contents.length > 0 ? all("merge", [dest]) : []),
      ...(onto
        ? all(
            true,
            [dest, ...into].filter((w) => PROTECTED_DIR.test(w.value.replace(/\/+$/, ""))),
          )
        : []),
    ];
  }
  if (name === "dd")
    return ops
      .filter((w) => w.value.startsWith("of="))
      .map((w) => ({ word: { ...w, value: w.value.slice(3) }, whole: false }));
  // A mode change may lock a folder's guarded files (`chmod -R 000 .agents`): refused on a folder that holds one.
  if (["chmod", "chown", "chgrp", "chflags"].includes(name))
    return [...all(false), ...all("merge")];
  // An editor writes what a `-c`/`+` command names too (`vim -c 'w! x'`).
  if (FILE_EDITORS.has(name))
    return all(
      false,
      argv.slice(1).flatMap((w) =>
        w.value
          .split(/[\s|]+/)
          .filter((p) => p !== "" && !/^[-+]/.test(p) && !/^w!?$|^[%.,\d]*[a-z]!?$/.test(p))
          .map((value) => ({ ...w, value })),
      ),
    );
  return all(false);
}

/** Formatters, linters and checkers run read-only: they may name a guarded file to check it. */
const CHECKS = {
  /**
   * @param {string[]} a
   */
  oxfmt: (a) => a.some((x) => x === "--check" || x === "--list-different"),
  /**
   * @param {string[]} a
   */
  prettier: (a) =>
    a.some((x) => ["--check", "-c", "--list-different", "-l"].includes(x)) &&
    !a.some((x) => x === "--write" || x === "-w"),
  /**
   * @param {string[]} a
   */
  oxlint: (a) => !a.some((x) => x.startsWith("--fix")),
  /**
   * @param {string[]} a
   */
  eslint: (a) => !a.some((x) => x.startsWith("--fix")),
  /**
   * @param {string[]} a
   */
  biome: (a) => !a.some((x) => /^--(?:write|apply|fix)/.test(x)),
  cspell: () => true,
};

/**
 * Any word of a program that is neither a known reader nor a writer with known targets (an editor's command, a
 * formatter, a script, `git config -f`) that names a guarded path is refused; one that names the tool
 * configuration asks. Wrappers are skipped: the program they run is checked in its turn.
 * @param {Invocation} inv
 * @param {Context} ctx
 */
function namedPaths(inv, ctx) {
  const { name, argv, args } = inv;
  if (READERS.has(name) || SHELLS.has(name) || Object.hasOwn(WRAPPERS, name)) return;
  if (
    WRITERS.has(name) &&
    !inPlace(name, args) &&
    !["tar", "bsdtar", "gtar", "perl", "ruby"].includes(name)
  )
    return;
  if (name === "git" && GIT_READS.has(gitCall(args).sub ?? "")) return;
  if (Object.hasOwn(CHECKS, name) && CHECKS[name](args)) return;
  // An interpreter's inline code is not prose here: code that names a guarded path may write it.
  const prose = ["python", "python3", "ruby", "perl", "bun", "deno"].includes(name)
    ? new Set()
    : proseIndexes(inv);
  for (let k = 1; k < argv.length; k++) {
    if (prose.has(k) || argv[k].dynamic || argv[k].value.includes(SUB)) continue;
    // Split on code punctuation too: inline code (`python3 -c "open('.claude/settings.json','w')"`) names paths.
    for (const piece of new Set([argv[k].value, ...argv[k].value.split(/[\s='"`(),;]+/)])) {
      if (piece === "" || piece.startsWith("-") || piece.includes("://") || piece.length > MAX_GLOB)
        continue;
      const e = piece.replace(/^~(?=\/|$)/, ctx.home);
      if (!e.startsWith("/") && ctx.lost) continue;
      spend(ctx, ctx.dirs.length);
      for (const dir of ctx.dirs) {
        const abs = posix.resolve(dir, e);
        // A quoted word is not globbed by the shell: its `*` is text (`--command 'SELECT * FROM t'`).
        for (const p of !argv[k].quoted && GLOB.test(e)
          ? globPaths(abs, ctx.cwd)
          : [abs, real(abs)]) {
          const why = guarded(p, piece, { home: ctx.home });
          if (why) return void ctx.hits.push(deny(why));
          const config = configured(p, piece);
          if (config) ctx.hits.push(ask(config));
        }
      }
    }
  }
}

/** A task or script name that deploys or releases. */
const DEPLOY_TASK = /(?:^|[:_-])(?:deploy|release|promote)(?:$|[:_-])/i;

/**
 * The deploy or release task a task runner or package manager runs, by name (`pnpm --filter x deploy`, `pnpm run
 * release`, `turbo run deploy`, `mise run deploy`, `make release`), or undefined.
 * @param {Invocation} inv
 */
function taskName(inv) {
  const { name, argv } = inv;
  const words = positional(inv.args.slice(0, inv.args.indexOf("--") >>> 0));
  /**
   * @type {(string | undefined)[]}
   */
  let tasks = [];
  if (["pnpm", "npm", "yarn", "bun"].includes(name)) {
    const valued = name === "npm" ? NPM_VALUED : PNPM_VALUED;
    const k = operand(argv, 1, valued);
    const sub = argv[k]?.value;
    tasks = ["run", "run-script", "rum", "urn"].includes(sub ?? "")
      ? [argv[operand(argv, k + 1, valued)]?.value]
      : name === "pnpm" || name === "yarn"
        ? [sub]
        : [];
  } else if (["turbo", "make", "just", "task", "nx"].includes(name)) tasks = words;
  else if (name === "mise") {
    const at = words[0] === "tasks" || words[0] === "task" ? 1 : 0;
    tasks = ["run", "r"].includes(words[at] ?? "") ? words.slice(at + 1) : [words[0]];
  }
  return tasks.find((t) => t !== undefined && DEPLOY_TASK.test(t));
}

/** node's options before the script whose value is the next word. */
const NODE_VALUED = new Set(
  "-r --require --import --loader --experimental-loader -C --conditions --input-type --env-file --title".split(
    " ",
  ),
);
/** Inline code that names a deploy, a secret or a guarded file or folder: refused in any language. */
const INLINE_DANGER =
  /\b(?:deploy|promote|rollback|publish|printenv|infisical|keychain|secrets?)\b|\bgit\b[^;\n]{0,200}\bpush\b|\.claude|\.agents|\.opencode|opencode\.jsonc?|\.git\/|lefthook|\.zsh|\.bash|\.profile|\.gitconfig|mise(?:\.local)?\.toml/i;
/**
 * JavaScript that runs a process, writes or removes files, reads the whole environment, opens the network or
 * evaluates code. A single named variable (`process.env.CI`) is not the whole environment.
 */
const JS_POWER = new RegExp(
  [
    String.raw`\bchild_process\b|\b(?:spawn|spawnSync|execSync|execFile|execFileSync|fork)\b|(?<![.\w$])exec\s*\(`,
    String.raw`\b(?:writeFile|appendFile|rm|rmdir|unlink|rename|copyFile|cp|mkdir|mkdtemp|symlink|link|chmod|chown|lchown|lchmod|utimes|lutimes|truncate|ftruncate|createWriteStream)(?:Sync)?\s*\(`,
    String.raw`(?<!\b(?:stdout|stderr)\s*\.\s*)\bwritev?(?:Sync)?\s*\(`,
    String.raw`\bprocess\s*\.\s*env\b(?!\s*\??\.\s*[A-Za-z_$])|\bprocess\s*\[|\bBun\s*\.\s*env\b(?!\s*\??\.\s*[A-Za-z_$])`,
    String.raw`\bfetch\s*\(|\bXMLHttpRequest\b|\bWebSocket\b|\bEventSource\b`,
    String.raw`(?<![.\w$])eval\s*\(|\bnew\s+Function\b|(?<![.\w$])Function\s*\(|\bconstructor\b|\bglobalThis\s*\[`,
    String.raw`\bprocess\s*\.\s*(?:binding|_linkedBinding|dlopen|kill)\b|\binternalBinding\b`,
    String.raw`\bBun\s*\.\s*(?:spawn|spawnSync|write|\$)|(?<![\w$])\$\s*\x60`,
    String.raw`\bDeno\s*\.\s*(?:Command|run|env|open\w*|create\w*|write\w*|remove\w*|rename\w*|copy\w*|mkdir\w*|symlink\w*|link\w*|chmod\w*|chown\w*|truncate\w*|connect\w*|listen\w*)\b`,
  ].join("|"),
);
/** A module specifier in JavaScript: `require('x')`, `import('x')`, `from 'x'`, `import 'x'`. */
const JS_SPECIFIER =
  /\b(?:require|import)\s*\(\s*(['"`])([^'"`]*)\1|\bfrom\s*(['"])([^'"]*)\3|\bimport\s*(['"])([^'"]*)\5/g;
/** A `require` or `import()` of a computed specifier. */
const JS_COMPUTED_LOAD = /\b(?:require|import)\s*\(\s*(?!['"`])/;
/** Builtins that run processes, open the network or evaluate code. */
const POWER_MODULES =
  /^(?:node:)?(?:child_process|https?|http2|net|tls|dgram|dns|vm|worker_threads|cluster|inspector|repl|module|wasi)(?:\/|$)/;
/** A named environment variable in JavaScript (`process.env.NAME`). */
const JS_ENV_NAME = /\bprocess\s*\.\s*env\s*\??\.\s*([A-Za-z_$][\w$]*)/g;

/**
 * True when JavaScript `text` runs a process, writes, reads the whole environment, opens the network, evaluates
 * code or loads anything but a builtin or a relative JSON file.
 * @param {string} text
 */
function jsPower(text) {
  if (JS_POWER.test(text) || JS_COMPUTED_LOAD.test(text)) return true;
  for (const m of text.matchAll(JS_SPECIFIER)) {
    const spec = m[2] ?? m[4] ?? m[6] ?? "";
    if (POWER_MODULES.test(spec)) return true;
    const builtin = spec.startsWith("node:") || builtinModules.includes(spec);
    if (!builtin && !/^\.{1,2}\/[^'"`]*\.json$/.test(spec)) return true;
  }
  return false;
}

/** Each interpreter's inline-code option, its valued options, and whether it reads code on stdin. */
const INLINE = {
  node: { code: /^(?:-e|-p|-pe|-ep|--eval|--print)$/, valued: NODE_VALUED, js: true, stdin: true },
  bun: { code: /^(?:-e|-p|--eval|--print)$/, valued: new Set(), js: true, stdin: false },
  python: { code: /^-c$/, valued: new Set(["-W", "-X", "-Q"]), js: false, stdin: true },
  python3: { code: /^-c$/, valued: new Set(["-W", "-X", "-Q"]), js: false, stdin: true },
  perl: { code: /^-[a-zA-Z]*[eE]$/, valued: new Set(["-I", "-x"]), js: false, stdin: false },
  ruby: { code: /^-[a-zA-Z]*e$/, valued: new Set(["-I", "-r", "-C"]), js: false, stdin: false },
  php: { code: /^-r$/, valued: new Set(["-c", "-d"]), js: false, stdin: false },
  osascript: { code: /^-e$/, valued: new Set(["-l", "-s"]), js: false, stdin: true },
};

/**
 * The code an interpreter is given inline or on stdin, or undefined when it runs a script file or a module.
 * `unknown` is code from a pipe or a file the guard cannot see.
 * @param {Invocation} inv
 * @returns {{ texts: string[], unknown: boolean, js: boolean } | undefined}
 */
function inlineCode(inv) {
  const { name, argv: a } = inv;
  if (name === "deno") {
    const at = a.findIndex((w, k) => k > 0 && w.value === "eval");
    if (at < 0) return undefined;
    const k = a.findIndex(
      (w, j) => j > at && !w.value.startsWith("-") && a[j - 1].value !== "--ext",
    );
    return k < 0
      ? { texts: [], unknown: true, js: true }
      : { texts: [a[k].value], unknown: false, js: true };
  }
  const spec = Object.hasOwn(INLINE, name) ? INLINE[name] : undefined;
  if (!spec) return undefined;
  /**
   * @type {string[]}
   */
  const texts = [];
  let found = false;
  for (let k = 1; k < a.length && a[k].value !== "--"; k++) {
    const v = a[k].value;
    const eq = spec.js ? /^--(?:eval|print)=([\s\S]*)$/.exec(v) : null;
    if (eq || spec.code.test(v)) {
      found = true;
      if (eq) texts.push(eq[1]);
      else if (k + 1 < a.length) texts.push(a[++k].value);
      continue;
    }
    if (v === "-m" && !spec.js) return undefined;
    if (!v.startsWith("-") || v === "-") break;
    if (spec.valued.has(v)) k++;
  }
  if (found) return { texts, unknown: false, js: spec.js };
  if (!spec.stdin) return undefined;
  const script = a[operand(a, 1, spec.valued)]?.value;
  const redirected = inv.cmd.redirects.some((r) => ["<", "<<", "<<-", "<<<"].includes(r.op));
  const stdin =
    script === undefined
      ? inv.cmd.piped || inv.fromStdin || redirected
      : script.includes(SUB) ||
        /^(?:-|\/dev\/stdin|\/dev\/fd\/\d+|\/proc\/self\/fd\/\d+)$/.test(script);
  if (!stdin) return undefined;
  const doc = inv.cmd.redirects.find((r) => ["<<", "<<-", "<<<"].includes(r.op));
  const text = doc && (doc.op === "<<<" ? doc.target.value : doc.target.heredoc);
  return text === undefined
    ? { texts: [], unknown: true, js: spec.js }
    : { texts: [text], unknown: false, js: spec.js };
}

/**
 * Code given inline (`node -e`, `bun -e`, `deno eval`, `python3 -c`, `perl -e`, `ruby -e`, `php -r`, `osascript
 * -e`) or on stdin: refused when it names a deploy or secret verb, a secret file or variable, or a guarded file or
 * folder; JavaScript that runs a process, writes, reads the whole environment, opens the network, evaluates code
 * or imports a package asks, as does code the guard cannot see. Read-only code passes.
 * @param {Invocation} inv
 * @param {Context} ctx
 */
function inlineRules(inv, ctx) {
  const code = inlineCode(inv);
  if (!code) return;
  for (const text of code.texts) {
    const secretFile = text
      .split(/[\s'"`(),;=+[\]{}]+/)
      .some((t) => t !== "" && isSecretPath(t, ctx.home));
    const secretVar =
      code.js && [...text.matchAll(JS_ENV_NAME)].some((m) => SECRET_VAR.test(m[1] ?? ""));
    if (INLINE_DANGER.test(text) || secretFile || secretVar || text.includes(SUB))
      return void ctx.hits.push(deny(WHY.nodeInline));
  }
  if (code.unknown) ctx.hits.push(ask(WHY.stdinCode));
  else if (code.js && code.texts.some(jsPower)) ctx.hits.push(ask(WHY.nodeCode));
}

/** The header lines of a patch that name the files it changes. */
const PATCH_HEADER =
  /^(?:diff --git "?a\/(.+?)"? "?b\/(.+?)"?|(?:---|\+\+\+) "?([^\t\n"]+)"?|rename (?:from|to) (.+)|copy (?:from|to) (.+))$/gm;
/** The largest patch file the guard reads; a larger one asks. */
const MAX_PATCH_BYTES = 8 << 20;
/** Options of `git apply`, `git am` and `patch` whose value is the next word. */
const PATCH_VALUED = new Set(
  "-p -C -d -o -r -B -z -D -F -V -Y -g --directory --exclude --include --whitespace --patch-format --resolvemsg".split(
    " ",
  ),
);

/**
 * The patches `git apply`, `git am` or `patch` would apply: the files it names (`-i`, `--input`, an operand, a `<`
 * redirect) and a here document's text; `piped` when it reads a pipe instead. Undefined when it applies nothing
 * (`--check`, `--stat`, `--dry-run`, `git am --continue`).
 * @param {Invocation} inv
 * @returns {{ files: string[], texts: string[], piped: boolean } | undefined}
 */
function patchInput(inv) {
  const { name, args } = inv;
  /**
   * @type {string[]}
   */
  let rest;
  if (name === "patch") {
    if (args.includes("--dry-run")) return undefined;
    rest = args;
  } else if (name === "git") {
    const call = gitCall(args);
    if (call.sub !== "apply" && call.sub !== "am") return undefined;
    rest = call.rest;
    const report = ["--check", "--stat", "--numstat", "--summary"].some((o) => rest.includes(o));
    if (call.sub === "apply" && report && !rest.includes("--apply")) return undefined;
    if (
      call.sub === "am" &&
      rest.some((a) =>
        /^--(?:continue|abort|skip|quit|resolved|retry|show-current-patch)(?:=|$)/.test(a),
      )
    )
      return undefined;
  } else return undefined;
  /**
   * @type {string[]}
   */
  const files = [];
  /**
   * @type {string[]}
   */
  const operands = [];
  for (let k = 0; k < rest.length; k++) {
    const a = rest[k];
    if (a === "-i" || a === "--input") files.push(rest[++k] ?? "");
    else if (a.startsWith("--input=")) files.push(a.slice("--input=".length));
    else if (PATCH_VALUED.has(a)) k++;
    else if (!a.startsWith("-") || a === "-") operands.push(a);
  }
  // `patch [original [patchfile]]`: its second operand is the patch; git's operands are all patches.
  files.push(...(name === "patch" ? operands.slice(1) : operands).filter((f) => f !== "-"));
  /**
   * @type {string[]}
   */
  const texts = [];
  for (const r of inv.cmd.redirects) {
    if (r.op === "<") files.push(r.target.value);
    else if (r.op === "<<" || r.op === "<<-") texts.push(r.target.heredoc ?? "");
    else if (r.op === "<<<") texts.push(r.target.value);
  }
  return {
    files,
    texts,
    piped: files.length === 0 && texts.length === 0 && (inv.cmd.piped || inv.fromStdin),
  };
}

/**
 * `git apply`, `git am` and `patch`: the patch is read, and one whose headers name a guarded or secret file is
 * refused; one from a pipe, or from a file the guard cannot read yet, asks.
 * @param {Invocation} inv
 * @param {Context} ctx
 */
function patchRules(inv, ctx) {
  const input = patchInput(inv);
  if (!input) return;
  if (input.piped) return void ctx.hits.push(ask(WHY.patchUnread));
  const texts = [...input.texts];
  for (const file of input.files) {
    const e = file.replace(/^(?:~|\$HOME|\$\{HOME\})(?=\/)/, ctx.home);
    if (e.includes(SUB) || e.includes("$") || (!e.startsWith("/") && ctx.lost))
      return void ctx.hits.push(ask(WHY.patchUnread));
    const at = ctx.dirs.map((d) => posix.resolve(d, e)).find((p) => existsSync(p));
    try {
      if (at === undefined || statSync(at).size > MAX_PATCH_BYTES) throw new Error("unread");
      texts.push(readFileSync(at, "utf8"));
    } catch {
      return void ctx.hits.push(ask(WHY.patchUnread));
    }
  }
  for (const text of texts)
    for (const m of text.matchAll(PATCH_HEADER))
      for (const named of m.slice(1)) {
        if (named === undefined || named === "/dev/null") continue;
        const p = named.trim();
        // A path with its first folder (`a/`, `b/`, a `-p1` prefix) and without it.
        for (const cand of new Set([p.replace(/^[ab]\//, ""), p, p.replace(/^[^/]*\//, "")])) {
          spend(ctx, ctx.dirs.length);
          const hit = ctx.dirs.some(
            (d) => guarded(posix.resolve(d, cand), cand, { home: ctx.home }) !== undefined,
          );
          if (hit || isSecretPath(cand, ctx.home))
            return void ctx.hits.push(deny(WHY.patchTouches(cand)));
        }
      }
}

/**
 * Every rule for one invocation of a program.
 * @param {Invocation} inv
 * @param {Context} ctx
 * @param {number} depth
 * @param {(argv: Word[], fromStdin?: boolean) => void} run
 */
function rules(inv, ctx, depth, run) {
  const { name, args } = inv;
  const add = (d) => ctx.hits.push(d);
  const words = positional(args);

  for (const a of inv.assigns) {
    if (skipsLefthook(a)) add(deny(WHY.hooksSkip(`\`${a}\``)));
    if (STARTUP_ENV.test(a)) add(deny(WHY.startupEnv(a.split("=")[0])));
  }
  wordRules(inv, ctx);
  const targets = writeTargets(inv);
  for (const { word, whole } of targets) checkTarget(word, ctx, whole);
  if (targets.length === 0) namedPaths(inv, ctx);
  if (["npm", "pnpm", "yarn", "bun", "turbo", "nx", "lerna"].includes(name) && words[0] !== "pkg")
    ctx.pkgRun = true;
  if (
    ["npm", "pnpm"].includes(name) &&
    ((words[0] === "pkg" && ["set", "delete"].includes(words[1] ?? "")) ||
      words[0] === "set-script")
  )
    ctx.pkgWrite = true;
  const task = taskName(inv);
  if (task !== undefined) add(deny(WHY.deployTask(task)));
  inlineRules(inv, ctx);
  patchRules(inv, ctx);
  if (SQL_CLIENTS.has(name)) ctx.sql = true;
  if (GUARDED.has(name) && computedCall(name, inv.argv.slice(1))) add(deny(WHY.computedArg(name)));
  // `xargs` adds words read from its input: to a guarded program they could be any subcommand or option.
  if (
    inv.fromStdin &&
    (GUARDED.has(name) || ((SHELLS.has(name) || name === "changeset") && words.length === 0))
  )
    add(deny(WHY.opaque));

  switch (name) {
    case "git": {
      gitRules(inv, args, ctx, depth, run);
      break;
    }
    case "gh": {
      add(deny(WHY.gh));
      break;
    }
    case "stackra": {
      const hit = startsDeploy(args, false);
      if (hit) add(deny(WHY.deploy(`stackra ${hit}`)));
      if (words[0] === "publish") add(ask(WHY.publish));
      if (
        words.includes("migrate") &&
        args.some((a) =>
          /^(?:--env(?:ironment)?=|-e=?)?prod(?:uction)?$|^--prod(?:uction)?$/i.test(a),
        )
      )
        add(deny(WHY.prodMigrate));
      break;
    }
    case "runway": {
      const hit = startsDeploy(args, true);
      if (hit) add(deny(WHY.deploy(`runway ${hit}`)));
      break;
    }
    case "encore": {
      // Verbs are read in order across the words, so an option between them (`secret --type prod set`) hides none.
      if (words.includes("deploy")) add(deny(WHY.deploy("encore deploy")));
      if (
        inOrder(words, "secret", "set") ||
        inOrder(words, "secret", "get") ||
        (inOrder(words, "secret", "list") && hasFlag(args, ["--values", "--value"]))
      )
        add(deny(WHY.encoreSecret));
      if (inOrder(words, "db", "reset") || inOrder(words, "env", "delete"))
        add(ask(WHY.encoreDestroy));
      if (inOrder(words, "db", "shell")) ctx.sql = true;
      break;
    }
    case "wrangler": {
      const local = args.includes("--local");
      const remote = args.includes("--remote");
      /**
       * @param {string[]} parts
       */
      const has = (...parts) => inOrder(words, ...parts);
      if (
        ["put", "bulk", "delete"].some((v) => has("secret", v)) ||
        words.some((w) => /^secret:(?:put|bulk|delete)$/.test(w))
      )
        add(deny(WHY.wranglerSecret));
      if (has("r2", "bucket", "delete") || has("d1", "delete") || has("kv", "namespace", "delete"))
        add(deny(WHY.productionData));
      if (
        (has("r2", "object", "delete") ||
          has("kv", "key", "delete") ||
          has("kv", "bulk", "delete")) &&
        !local
      )
        add(deny(WHY.productionData));
      if (has("d1", "execute")) {
        ctx.sql = true;
        if (remote && args.some((a) => /\b(?:DROP|DELETE|TRUNCATE)\b/i.test(a)))
          add(deny(WHY.productionData));
        else if (remote && hasFlag(args, ["--file"])) add(ask(WHY.d1Remote));
      }
      if (has("d1", "migrations", "apply") && remote) add(ask(WHY.d1Remote));
      if (
        words.some((w) => ["deploy", "rollback", "delete", "preview"].includes(w)) ||
        has("pages", "deployment", "create")
      )
        add(ask(WHY.wranglerShip));
      break;
    }
    case "eas": {
      if (
        /^(?:submit|deploy|update|workflow:run|channel:(?:edit|rollout)|update:(?:republish|rollback|roll-back-to-embedded|revert-update-rollout)|[\w-]+:delete)$/.test(
          words[0] ?? "",
        ) ||
        args.some((a) => a.startsWith("--auto-submit"))
      )
        add(ask(WHY.eas));
      break;
    }
    case "infisical": {
      const at = words.indexOf("secrets");
      const next =
        at >= 0
          ? words
              .slice(at + 1)
              .find((w) => ["get", "set", "delete", "folders", "generate-example-env"].includes(w))
          : undefined;
      if (
        words.includes("export") ||
        words.includes("run") ||
        words.includes("token") ||
        (words.includes("user") && words.includes("get") && words.includes("token")) ||
        (words.includes("login") && args.includes("--plain")) ||
        (at >= 0 && (next === undefined || next === "get" || next === "set"))
      )
        add(deny(WHY.infisical));
      else if (words.includes("delete")) add(ask(WHY.infisicalDelete));
      break;
    }
    case "security": {
      if (
        ["find-generic-password", "find-internet-password", "dump-keychain", "export"].includes(
          words[0] ?? "",
        )
      )
        add(deny(WHY.keychain));
      break;
    }
    case "printenv": {
      add(deny(WHY.printsEnv));
      break;
    }
    case "export":
    case "declare":
    case "typeset":
    case "readonly":
    case "local": {
      if (words.length === 0 || (name !== "export" && args.some((a) => /^-[a-zA-Z]*p/.test(a))))
        add(deny(WHY.printsEnv));
      for (const w of words) {
        if (skipsLefthook(w)) add(deny(WHY.hooksSkip(`\`${w}\``)));
        if (STARTUP_ENV.test(w)) add(deny(WHY.startupEnv(w.split("=")[0])));
        const key = w.split("=")[0];
        if (
          w.includes("=") &&
          GIT_ENV.test(key) &&
          !(EDITORS.has(key) && SAFE_VIEWER.test(w.slice(key.length + 1)))
        )
          add(deny(WHY.gitProgram(`${key}=`)));
      }
      break;
    }
    case "set": {
      if (args.length === 0) add(deny(WHY.printsEnv));
      break;
    }
    case "ps": {
      if (
        args.some(
          (a, j) =>
            /^-[a-zA-Z]*E/.test(a) ||
            (/^[a-zA-Z]*e[a-zA-Z]*$/.test(a) &&
              !/^-[a-zA-Z]*[oOpUuGgtMNc]$/.test(args[j - 1] ?? "")),
        )
      )
        add(deny(WHY.processEnv));
      break;
    }
    case "launchctl": {
      if (words[0] === "procinfo") add(deny(WHY.processEnv));
      if (words[0] === "getenv") add(deny(WHY.printsEnv));
      break;
    }
    case "jq":
    case "gojq":
    case "jaq": {
      const program = inv.argv[[...proseIndexes(inv)][0] ?? -1]?.value ?? "";
      if (/(?:^|[^\w.$])env\b|\$ENV\b/.test(program)) add(deny(WHY.printsEnv));
      break;
    }
    case "awk":
    case "gawk":
    case "mawk":
    case "nawk": {
      if (args.some((a) => /\bENVIRON\b/.test(a))) add(deny(WHY.printsEnv));
      break;
    }
    case "lefthook": {
      if (words[0] === "uninstall") add(deny(WHY.hooksSkip("`lefthook uninstall`")));
      break;
    }
    case "mise": {
      // `mise set`, `use` and the like write mise.toml, which runs before node (and so before the guard).
      const at = words.findIndex((w) => !["config", "settings"].includes(w));
      const verb = words[at];
      if (["set", "use", "u", "unuse", "trust", "link", "add"].includes(verb ?? "")) {
        if (args.some((a) => MISE_CODE.test(a))) add(deny(WHY.nodeOptions));
        else add(ask(WHY.toolConfig(`mise ${verb}`)));
      }
      break;
    }
    case "scalar": {
      add(deny(WHY.networkGit));
      break;
    }
    case "changeset": {
      if (words[0] === "version") add(deny(WHY.changesetVersion));
      if (words[0] === "publish") add(ask(WHY.publish));
      break;
    }
    case "npm":
    case "pnpm":
    case "yarn": {
      if (words.includes("publish")) add(ask(WHY.publish));
      if (words.includes("changeset:version")) add(deny(WHY.changesetVersion));
      if (name === "npm" && ctx.unattended && ["exec", "x"].includes(words[0] ?? ""))
        add(deny(WHY.unattended));
      break;
    }
    case "drizzle-kit":
    case "mikro-orm": {
      if (/^(?:push|migrate|migration:up|schema:update)$/.test(words[0] ?? ""))
        add(deny(WHY.schemaPush));
      break;
    }
    case "man": {
      if (
        args.some(
          (a) =>
            /^-[a-zA-Z]*[PHBTC]/.test(a) ||
            /^--(?:pager|html|browser|troff|ditroff|config-file)/.test(a),
        )
      )
        add(deny(WHY.man));
      break;
    }
    case "flarectl": {
      if (words[0] === "dns") add(deny(WHY.productionData));
      break;
    }
    default: {
      if (name.startsWith("git-")) gitRules(inv, [name.slice(4), ...args], ctx, depth, run);
    }
  }
  if (SHELLS.has(name)) shell(inv, ctx, depth);

  // A program named further along the words, behind a wrapper the guard does not know (`with-tool git push`).
  const prose = proseIndexes(inv);
  for (let k = 1; k < inv.argv.length; k++) {
    if (prose.has(k)) continue;
    const behind = programName(inv.argv[k]);
    if (behind !== "git" && behind !== "stackra" && behind !== "runway" && behind !== "wrangler")
      continue;
    const rest = inv.argv.slice(k + 1).map((w) => w.value);
    if (computedCall(behind, inv.argv.slice(k + 1))) add(deny(WHY.computedArg(behind)));
    if (behind === "git") {
      const call = gitCall(rest);
      if (call.sub === "push") add(deny(WHY.push));
      else if (call.sub && (NETWORK_GIT.has(call.sub) || call.sub.startsWith("credential")))
        add(deny(WHY.networkGit));
      const skip = hookSkip(call.configs, call.sub, call.rest);
      if (skip) add(deny(WHY.hooksSkip(skip)));
    } else if (behind === "wrangler") {
      if (["put", "bulk", "delete"].some((v) => inOrder(positional(rest), "secret", v)))
        add(deny(WHY.wranglerSecret));
    } else {
      const hit = startsDeploy(rest, behind === "runway");
      if (hit) add(deny(WHY.deploy(`${behind} ${hit}`)));
    }
  }
}

/**
 * Every invocation of one argument list, outermost first: the program it names and, through each wrapper it knows,
 * the program that one runs. Each is checked as it is found.
 * @param {Word[]} words
 * @param {SimpleCommand} cmd
 * @param {Context} ctx
 * @param {number} depth
 * @param {boolean} fromStdin
 */
function check(words, cmd, ctx, depth, fromStdin = false) {
  if (depth > MAX_DEPTH) throw new Unreadable(`nesting deeper than ${MAX_DEPTH} levels`);
  let argv = words;
  /**
   * @type {string[]}
   */
  const assigns = [];
  for (let round = 0; round < 32 && argv.length > 0; round++) {
    let i = 0;
    while (i < argv.length && !argv[i].quoted && KEYWORDS.has(argv[i].value)) i++;
    while (i < argv.length && ASSIGN.test(argv[i].value)) assigns.push(argv[i++].value);
    argv = argv.slice(i);
    if (argv.length === 0) {
      for (const a of assigns) if (skipsLefthook(a)) ctx.hits.push(deny(WHY.hooksSkip(`\`${a}\``)));
      return;
    }
    const name = programName(argv[0]);
    if (name === null) {
      ctx.hits.push(deny(WHY.computed));
      return;
    }
    /**
     * @type {Invocation}
     */
    const inv = {
      argv,
      name,
      args: argv.slice(1).map((w) => w.value),
      assigns: [...assigns],
      cmd,
      fromStdin,
    };
    /**
     * @param {Word[]} inner
     */
    const run = (inner, stdin = false) => check(inner, cmd, ctx, depth + 1, stdin);
    rules(inv, ctx, depth, run);
    const wrapper = Object.hasOwn(WRAPPERS, name) ? WRAPPERS[name] : undefined;
    const next = wrapper?.(inv, ctx, depth, run);
    if (next === null || next === undefined) return;
    argv = argv.slice(next);
  }
}

/** Variable names that hold a secret value: tokens, secrets, passwords, keys, credentials, DSNs, database URLs. */
const SECRET_VAR =
  /TOKEN|SECRET|PASSW(?:OR)?D|CREDENTIAL|_KEY(?:_|$)|_PAT$|(?:^|_)DSN$|DATABASE_URL/;

/**
 * Reads shell text and records a decision for everything it would run, substitutions and nested scripts included.
 * @param {string} text
 * @param {Context} ctx
 * @param {number} depth
 */
function analyse(text, ctx, depth) {
  if (depth > MAX_DEPTH) throw new Unreadable(`nesting deeper than ${MAX_DEPTH} levels`);
  if (text.length > MAX_LENGTH) throw new Unreadable(`longer than ${MAX_LENGTH} characters`);
  const { tokens, nested } = lex(text);
  for (const inner of nested) analyse(inner, ctx, depth + 1);
  for (const cmd of simpleCommands(tokens)) {
    const all = [...cmd.words, ...cmd.redirects.map((r) => r.target)];
    for (const w of all)
      for (const name of w.expansions)
        if (name === "!") ctx.hits.push(deny(WHY.indirect));
        else if (SECRET_VAR.test(name)) ctx.hits.push(deny(WHY.secretVar(name)));
    for (const { op, target } of cmd.redirects) {
      if (op === "<<" || op === "<<-") continue;
      const v = target.value;
      if (WRITES.has(op)) checkTarget(target, ctx);
      if (INBOX.test(v)) ctx.hits.push(deny(WHY.inbox));
      if (op !== "<<<" && isSecretPath(v, ctx.home)) ctx.hits.push(deny(WHY.secretFile(v)));
    }
    check(cmd.words, cmd, ctx, depth);
  }
}

/**
 * The decision for one shell command.
 * @param {unknown} command
 * @param {{ cwd: string, home?: string, unattended?: boolean }} options
 * @returns {Decision}
 */
export function decideCommand(command, { cwd, home = homedir(), unattended = false }) {
  if (typeof command !== "string")
    return deny("the call carries no command text, so the guard cannot check it.");
  REALPATHS.clear();
  /**
   * @type {Context}
   */
  const ctx = {
    cwd,
    home,
    unattended,
    hits: [],
    sql: false,
    dirs: [cwd],
    lost: false,
    text: command,
  };
  try {
    analyse(command, ctx, 0);
  } catch (error) {
    if (error instanceof Unreadable) return deny(WHY.unreadable(error.message));
    throw error;
  }
  if (ctx.sql && /\bDROP\s+(?:DATABASE|SCHEMA)\b/i.test(command))
    ctx.hits.push(deny(WHY.dropDatabase));
  if (ctx.pkgWrite && ctx.pkgRun) ctx.hits.push(deny(WHY.pkgRace));
  return (
    ctx.hits.find((d) => d.decision === "deny") ??
    ctx.hits.find((d) => d.decision === "ask") ??
    ALLOW
  );
}

/**
 * The decision for one hook payload (Claude Code's PreToolUse input; the OpenCode plugin builds the same shape).
 * Unattended (OpenCode) turns an ask into a deny, and also refuses running registry code (`npx` and the like).
 * @param {unknown} payload
 * @param {{ unattended?: boolean, home?: string }} [options]
 * @returns {Decision}
 */
export function decide(payload, { unattended = false, home = homedir() } = {}) {
  if (payload === null || typeof payload !== "object")
    return deny("the hook input is not a JSON object, so the call is refused.");
  const { tool_name: tool, tool_input: input, cwd: at } = payload;
  if (typeof tool !== "string" || input === null || typeof input !== "object")
    return deny("the hook input names no tool or no tool input, so the call is refused.");
  const cwd = typeof at === "string" && at !== "" ? at : process.cwd();
  /**
   * @type {Decision}
   */
  let d;
  try {
    if (tool === "Bash") d = decideCommand(input.command, { cwd, home, unattended });
    else if (tool === "PowerShell") d = deny(WHY.powershell);
    else if (WRITE_TOOLS.has(tool))
      d = decideWrite(input.file_path ?? input.notebook_path, { cwd, home, input });
    else d = ALLOW;
  } catch (error) {
    d = deny(`the guard failed (${error?.message}), so the call is refused.`);
  }
  if (unattended && d.decision === "ask")
    return {
      decision: "deny",
      reason: `${d.reason} OpenCode runs unattended, so an ask is a deny.`,
    };
  return d;
}

/** The hook's answer on stdout for a decision: nothing for an allow, so the settings' rules still apply. */
export function answer(d, event = "PreToolUse") {
  if (d.decision === "allow") return "";
  return `${JSON.stringify({ hookSpecificOutput: { hookEventName: event, permissionDecision: d.decision, permissionDecisionReason: d.reason } })}\n`;
}

/** True when this file is the program node runs, not a module the OpenCode plugin or a test imports. */
function isMain() {
  try {
    return import.meta.url === pathToFileURL(realpathSync(process.argv[1] ?? "")).href;
  } catch {
    return false;
  }
}

if (isMain()) {
  try {
    /**
     * @type {unknown}
     */
    let payload;
    try {
      payload = JSON.parse(readFileSync(0, "utf8"));
    } catch {
      payload = undefined;
    }
    const event = payload?.hook_event_name;
    // A NODE_OPTIONS preload in the session's environment runs before this line: the guard cannot see it, and
    // refusing every call for it would lock out honest setups (a debug terminal, `--import tsx`), so it is not read.
    const d = decide(payload, { unattended: process.argv.includes("--unattended") });
    process.stdout.write(answer(d, typeof event === "string" ? event : "PreToolUse"));
  } catch (error) {
    // Exit 2 blocks the call in Claude Code and shows this text to the agent.
    process.stderr.write(
      `Agent guard: the guard failed (${error?.message}), so the call is refused.\n`,
    );
    process.exit(2);
  }
}
