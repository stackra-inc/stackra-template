---
title: Secrets
always: true
description: Secret management and environment configuration
---

# Secrets

Stackra keeps every secret value as a SOPS file in the private repository `figentra/secrets`, encrypted with Google
Cloud KMS (ADR 0525, which replaces Infisical; ADR 0173's runway sync stands). Runway syncs production values into the
runtimes on deploy. Secret names are in git; values never are, except as ciphertext in `figentra/secrets`.

**Invariant: nobody reads a value.** A value is set by a human, generated, or written by the secret-manager flow
(section 3, ADR 0257), without anyone, the agent included, ever seeing it.

## 1. App Secrets (Encore, generated app)

Services are plain TypeScript and hold no Encore files. The Encore application is generated into the
gitignored `.stackra/encore` (ADR 0091), and app secrets reach it through Encore `secret()` there:

```typescript
import { secret } from "encore.dev/config";

const stripeSecretKey = secret("STRIPE_SECRET_KEY");
```

- A product's runtime secrets live in its scope `products/<product>/<dev|staging|production>`. Runway syncs them into
  Encore, Cloudflare Workers and EAS on deploy, from the CI job that decrypted the scope (ADR 0173, ADR 0525)
- A human sets each value per environment, or `pnpm secrets:generate` makes a random one; an agent only names the
  secret (ADR 0257)
- Never in git as plain text
- Every name is declared once in code (ADR 0173 amendment 2026-11-04): `Config({ schema, env })` or `@Secret`, never
  a raw `process.env.X` (`stackra/no-raw-env`). `runway env check` fails on a name with no declaration or no home in
  `figentra/secrets`; `runway env sync` pushes values to the runtimes; no command prints a value

## 2. Dev/CI Secrets

### Layout (`figentra/secrets`, ADR 0525)

One file per secret, `<scope>/<NAME>.enc.yaml`; `catalog.yaml` lists every name with its owner, purpose, kind and
rotation (`pnpm secrets:catalog`). Each scope has its own KMS key:

- `agents` - developer and agent tokens (the root scripts, MCP servers); only the owner's Google login decrypts it
- `ci/build[/folder]` - read-only build tokens (every CI job, PR checks, testbed), e.g. `ci/build/registry`
- `ci/deploy[/folder]` - deploy and release credentials for dev and staging
- `ci/production[/folder]` - production credentials, granted only to a `production` environment job on main
- `ci/flow[/folder]` - the Flow gate App (`ci/flow/gate`)
- `products/<product>/<dev|staging|production>` - a product's runtime secrets, synced by runway

Who may decrypt which scope is figentra/infra's `estate/secret-callers.mjs`, never a repository secret.

### How to Use

**Local development:**

A token reaches a process only through the pnpm script that needs it (`pnpm bot:gh`, `pnpm linear`, `pnpm bot:git`).
Each runs `node tools/scripts/secrets-exec.mjs --names A,B -- <command>` in core, which decrypts only the names it lists
from a local clone of `figentra/secrets` (`~/.stackra/secrets`) in memory, puts them in the child's environment only
and prints nothing. A tool in another repository reads its values from its own environment and leaves it to the caller
to provide them. A new flow that needs a token gets its own pnpm script that names its secrets.

**CI/CD:**

A job decrypts one scope with core's action, after its Toolchain (mise) step, and needs `permissions: id-token: write`:

```yaml
- name: Registry token (sops)
  uses: figentra/stackra/.github/actions/secrets-decrypt@<sha> # @stackra/runway@<version>
  with:
    scope: ci/build/registry
    names: STACKRA_REGISTRY_TOKEN
```

It signs in to Google Cloud as the job itself (Workload Identity, no stored key) and puts the named values, masked,
into the job's environment. Workers deploy from CI with `CLOUDFLARE_API_TOKEN` from `ci/deploy` (or `ci/production`)
(ADR 0284, ADR 0289). A workstation `encore deploy` stays denied (`Bash(encore deploy*)` in `.claude/settings.json`,
`encore deploy*` in `opencode.jsonc`, and the agent guard): Encore deploys run from a CI workflow, staging on a merge
to main and production behind the owner's Environment approval, once a repository ships an Encore app (ADR 0468
decision 6).

**MCP servers:**
A server that needs a secret starts through `stackra mcp exec -- <command>`, which decrypts only the `$NAME` values
the command lists, from the `agents` scope (`$STACKRA_SECRETS_DIR`, default `~/.stackra/secrets`); `stackra mcp sync`
refuses a `$NAME` anywhere else in `.mcp.yaml`. No server in `.mcp.yaml` needs one today: the remote servers sign in
with OAuth and Context7 runs without a key.

### Required Secrets

In `agents` (local): none for an MCP server; `.mcp.yaml` names no secret.

In `ci/build`, `ci/deploy` and `ci/production` (CI/CD):

- `TURBO_TOKEN` - Turborepo remote cache
- `UNIWIND_AUTH_TOKEN` - Uniwind Pro CI/CD licence for the Quality Gate install (ADR 0310)
- `CLOUDFLARE_API_TOKEN` - Cloudflare Worker deploys from CI (ADR 0284, ADR 0289)
- `ENCORE_API_KEY` - Encore deployment from CI, once a repository ships an Encore app (ADR 0468)
- `SENTRY_AUTH_TOKEN` - Sentry releases (optional)

## 3. Writing a value (secret-manager flow, ADR 0257)

Every write goes through core's scripts, never by hand: each opens a pull request in `figentra/secrets` that merges
itself, hands the value to sops on stdin and appends a names-only line to `~/.stackra/secrets-audit.log`.

- `pnpm secrets:put NAME --scope <scope>` - one human value (an API key, a store key), from
  `~/Secrets-inbox/<NAME>[.ext]` or the owner's hidden prompt.
- `pnpm secrets:import --scope <scope> [FILE…] | --tree | --list` (each with `--dry-run`) - several inbox files.
- `pnpm secrets:generate NAME --scope <scope>` and `pnpm secrets:rotate NAME --scope <scope>` - a random machine
  secret, made in memory; `--missing` fills every generated catalog name that has no file.

The owner drops one file per secret into `~/Secrets-inbox/` (outside every repo, never synced). The file name is the
secret name (`SCREAMING_SNAKE`, one extension stripped: `STACKRA_REVIEWER_PRIVATE_KEY.pem`), or files go in
scope-shaped folders (`agents/`, `ci/deploy/`, `products/<product>/<env>/`). A non-file value (an App ID) is a file
holding just that value; there is no `--value` flag.

- An agent never writes `ci/flow`, `ci/infra` or any `registry` folder; the scripts refuse, and the owner runs those.
- A production scope is written only after the owner's yes in the conversation.
- Any agent may run the scripts: the permission rules cannot tell agents apart, and the scripts never output a value.
  The `secret-manager` and `vault-keeper` agents are the ones that are told to.
- No agent reads, lists, copies or moves anything in `~/Secrets-inbox/`. The permission rules and the agent guard
  below catch some of the obvious attempts; they are an accident guard, not a security boundary.

## Forbidden Patterns

1. **No `.env` files** - Use the pnpm script that runs `secrets-exec.mjs`, or the CI decrypt step
2. **No hardcoded secrets** - Not in code, not in git
3. **No secret values in configs** - Only secret references
4. **No decrypting by hand** - An agent never runs `sops -d`, `sops decrypt`, `sops exec-env` or `sops exec-file`, and
   never runs `secrets-exec.mjs` itself or for names its task did not give it: either hands a value to a command the
   agent chose

### Enforced by Permission Rules

The deny and ask lists of `.claude/settings.json` and `opencode.jsonc` enforce these rules as prefix rules, the floor
in every mode. Their shell rules match the text of a command, so they stop the plain forms named below and not every
way to write the same thing: a prefix rule does not stop `sh -c`, an interpreter one-liner, a glob, a variable, an
absolute program path, or a `cd` followed by a relative path. The agent guard (next section) reads through some of
those forms; "The Rules and the Guard Together" below names forms that one stops and the other does not, and forms
that neither stops. Where neither stops a form, the rule alone applies.

- Environment listings: `env` and `printenv` are denied (`Bash(env)`, `Bash(printenv*)`, `Bash(pnpm env*)`,
  `Bash(pnpm printenv*)`; OpenCode `env`, `printenv*`). So are process-environment listings: `ps` with `-E` or the
  BSD `e` and `eww` forms (`Bash(ps *-*E*)`, `Bash(ps e*)`, `Bash(ps *eww*)` and their `aux` and `ax` forms),
  `/proc/<pid>/environ` (`Bash(*/proc/*/environ*)`, `Read(//proc/**/environ)`), `launchctl procinfo`, `getenv` and
  `export`, and the shell's own listings: a bare `export`, `set`, `declare -x` or `typeset -x`, and `export -p`,
  `declare -p`, `typeset -p`, `env -0`, `compgen -e` (OpenCode the same patterns).
- The bot token: `pnpm bot:token` and its flag forms, `node …bot-token.mjs` (also behind `infisical …`) and
  `figentra bot token` (also behind `pnpm exec`, `npx`, `mise exec --` and `infisical …`) are denied
  (`Bash(pnpm bot:token*)` and its flag forms, `Bash(node *bot-token.mjs*)`, `Bash(infisical * node *bot-token.mjs*)`,
  `Bash(figentra bot token*)` and its prefixed forms; OpenCode `node *bot-token*`, `*figentra bot token*`, and its
  `pnpm exec *` and `npx *` denies, which also stop `node …bot-token.mjs` behind those two runners). In Claude
  Code, `npx node …bot-token.mjs` asks (`Bash(npx *)`).
- Infisical, until no workflow uses the CLI: `infisical export`, `infisical secrets get`/`set`, a token read and a raw
  `infisical run` are denied (`Bash(infisical export*)`, `Bash(infisical secrets get*)`, `Bash(infisical *run *)` and
  their forms; OpenCode denies `infisical*`).
- The import confirm: in Claude Code, `pnpm secrets:import … --confirm`, `node …secrets-import.mjs … --confirm` and
  `figentra secrets import … --confirm` (the last also behind `pnpm exec`, `npx` and `mise exec --`) are denied, so
  the owner runs them (`Bash(pnpm secrets:import* --confirm*)`, `Bash(node *secrets-import.mjs* --confirm*)`,
  `Bash(figentra secrets import* --confirm*)` and its prefixed forms); `npx node …secrets-import.mjs … --confirm`
  asks (`Bash(npx *)`). OpenCode denies every `pnpm` command that names `secrets:` (`pnpm *secrets:*`) and every
  command that names `secrets-import` or `figentra secrets import` (`*secrets-import*`, `*figentra secrets import*`).
- Decrypting by hand: `sops` with `-d`, `--decrypt`, `decrypt`, `exec-env`, `exec-file` or `edit` is denied, alone or
  after a runner such as `pnpm exec`, `npx` or `mise exec --` (`Bash(sops *-d*)`, `Bash(sops *decrypt*)`,
  `Bash(sops *exec-*)`, `Bash(sops edit*)` and their `* sops …` forms; OpenCode the same). A direct run of
  `secrets-exec.mjs` under its own name is denied behind any runner (`Bash(*secrets-exec.mjs* --names*)`; the script
  will not run without `--names`); the pnpm script that wraps it still runs. The bare `sops <file>` form, which also
  decrypts, is not matched; Rule 4 above alone applies to it.
- The inbox through file tools: every Read, Grep, Glob, Write and Edit under `~/Secrets-inbox/`, and a read of the
  import confirm key, is denied (`Read(~/Secrets-inbox/**)`, `Edit(~/Secrets-inbox/**)`,
  `Read(~/.stackra/secrets-confirm.key)`; OpenCode `read`, `edit`, `glob`, `grep` and `external_directory` on
  `~/Secrets-inbox*`).
- The inbox through the shell: a command that names `Secrets-inbox`, `secrets-inbox` or `secrets-confirm.key` anywhere
  is denied (`Bash(*Secrets-inbox*)`, `Bash(*secrets-inbox*)`, `Bash(*secrets-confirm.key*)`), and so is a recursive
  search that starts at home: `find ~ …` or `find $HOME …`, and `grep -r`, `grep -R` or `rg` with `~` as the last
  word (`Bash(find ~ *)`, `Bash(grep -r* ~)`, `Bash(rg * ~)` and their forms; OpenCode the same). Not matched: another
  letter case of the inbox name, a home search whose root is not the last word, and `du`, `cp -a/-r`, `tar`, `rsync`
  or `zip` of home or above; the rule alone applies to those. `pnpm secrets:import` never needs to do any of these.
- Secret files: reads of `.env`, `.env.*` (`.env.example` included in `.claude/settings.json`), `.dev.vars`, `*.pem`,
  `*.key` and `.secrets.local.*` are denied (`Read(//**/.env)`, `Read(//**/.env.*)`, `Read(//**/.dev.vars)`,
  `Read(//**/*.pem)`, `Read(//**/*.key)`, `Read(//**/.secrets.local.*)`; OpenCode `read` on the same names, with
  `.env.example` allowed). Writes to `.env` and `.env.*` are denied (`Edit(//**/.env)`, `Edit(//**/.env.*)`; OpenCode
  `edit` `*.env`, `*.env.*`). Writes to `.dev.vars`, `.ci-env` and `.sentryclirc` are denied through the file tools
  (`Edit(//**/.dev.vars)`, `Edit(//**/.ci-env)`, `Edit(//**/.sentryclirc)`; OpenCode `edit` on the same names) and
  through a shell command that ends with one of those names (`Bash(*.dev.vars)`, `Bash(*.ci-env)`,
  `Bash(*.sentryclirc)`; OpenCode the same). That also stops an agent copying `.dev.vars.example` to `.dev.vars`: a
  person does that step. A target that is quoted, built or not the last word is not matched; the rule alone applies.
- `.gitleaks.toml`: `gitleaks` scans each commit (the pre-commit hook in `lefthook.yml`) and CI for accidental secret
  commits.

### Blocked by the Agent Guard

Scope: the agent guard is an accident guard for a cooperating agent. It does not stop a determined one: an agent
that writes a script and runs it, or runs an interpreter on a file, gets past any guard that reads command text.
What closes the rest is managed settings on the machine, a guard path the agent cannot write, and no deploy or
secret credentials in the agent's session.

`.agents/hooks/guard.mjs` runs before every Bash, PowerShell, Write, Edit, MultiEdit and NotebookEdit call (the
`PreToolUse` hooks in `.claude/settings.json`; it refuses PowerShell, which it cannot read), and the OpenCode plugin
`.opencode/plugins/guard/` puts every shell and edit call to the same rules, an ask counting as a deny there. The
plugin runs the guard in a child process and denies when it gives no answer within 3 seconds. The rule set was
reviewed in six independent passes; a change must keep the template's everyday corpus and the differential check (every
decision compared with the previous guard's) clean.

It reads a command through its wrappers (`pnpm exec`, `pnpm <bin>`, `npx`, `mise exec --`, `sh -c`, `eval`, `trap`,
`env`, `xargs`, `parallel`, `find -exec`, `$(…)`, a root package script) and refuses what it cannot read: an open
quote, a computed command name, a computed word of git, stackra, runway, wrangler, encore, infisical, eas or
lefthook (`git $X`, `stackra ${X}`), a computed path a command deletes or writes, and a script read from stdin
(`… | sh`, `bash /dev/stdin`, `bash <(…)`). Its work is bounded: globs are matched in linear time, no regular
expression is built from the command, and a call of more than 8,192 words or 2,048 path checks is refused at once.

The guard runs twice per call, under one matcher, and a deny from either blocks:

- exec form, `"command": "node"` with `"args": ["${CLAUDE_PROJECT_DIR}/.agents/hooks/guard.mjs"]`: no shell starts,
  so no shell startup file or shell function runs first;
- shell form, `command node "$CLAUDE_PROJECT_DIR/.agents/hooks/guard.mjs" || exit 2`: `command` skips a shell
  function named `node`, and a missing guard or `node` exits 2, which blocks on every release.

Both set `"onFailure": "block"`, so on a release that reads it a crash, a timeout or unreadable output blocks too.
The answer depends only on the call (and the files it names), so the two runs agree.

- Commands: blocks `printenv`, a bare `env`, `export -p`, `declare -p|-x`, a bare `set`, `${!name}`, `jq env`, awk's
  `ENVIRON`, launchctl's variable and process reads, process-environment listings (`ps -E`, `ps eww`,
  `/proc/<pid>/environ`), a `$…` expansion whose name holds TOKEN, SECRET, PASSWORD, PASSWD, CREDENTIAL or `_KEY`,
  ends in `_PAT` or `DSN`, or is `DATABASE_URL`, `wrangler secret put|bulk|delete` and `encore secret set|get`
  (options between the words included), the keychain reads (`security find-*-password`, `dump-keychain`, `export`)
  and the Infisical rules (`infisical export`, `infisical secrets` bare or `get`/`set`, `infisical run`, the token
  commands) until no workflow uses the CLI.
- Secret files: blocks any command word or redirect that names one (`.env*` except `*.example`, `.dev.vars`, `.ci-env`,
  `.sentryclirc`, `*.pem`, `*.key`, `*.p12`, `*.pfx`, `secrets.json` and its YAML and env forms, `credentials.json`,
  `*.secrets*`, SSH keys, and the credential files under home: gh, git, AWS, gcloud, Azure, kube, Terraform,
  Infisical, sops and age keys, registry and CLI logins), apart from a search pattern (`grep`, `rg`, `git grep`), a
  program's inline code (`node -e`, `jq`, `awk`, `sed`), an `echo` or `printf` argument, a commit message and a
  name-only command (`ls`, `stat`, `git check-ignore`, find's start folders and name patterns unless it runs
  `-exec` or `-delete`).
- `.env.example` holds names only: reading it passes. Writing it is denied on every route, because the Claude Code
  settings deny editing `.env.*`; `opencode.jsonc` allows the edit, but the plugin puts it to the guard.
- Inbox: blocks any command word that names `Secrets-inbox` (any case) or the import confirm key, with the same
  exemptions. It does not expand globs or follow `cd` into home; the settings deny the file tools there.
- Guarded files: every secret file above (`.env.example` included), the inbox, `.claude/settings.json` and
  `.claude/settings.local.json`, the guard itself (`.agents/hooks/`, `.opencode/plugins/`, `opencode.jsonc`), the
  git hooks and git's configuration (`.git/hooks/`, `.git/config`, `.git/info/`, `lefthook-local.yml`,
  `~/.gitconfig`), and the shell startup files (`.zshenv`, `.zshrc`, `.zprofile`, `.zlogin`, `.bashrc`,
  `.bash_profile`, `.bash_login`, `.profile` and the fish configuration, in any folder).
- Writes: Write, Edit, MultiEdit and NotebookEdit of a guarded file are denied. A command is denied when it writes,
  deletes, moves or links a guarded file, or changes the mode of one or of a folder that holds one: through
  redirects, the `rm` family, `mv`, `cp`, `ln`, `install`, `rsync`, `scp`, `ditto`, `dd`, `tee`, `truncate`,
  `chmod`, `chown`, `sed -i`, `perl -i`, `awk -i inplace`, `yq -i`, `sponge`, an editor (`vim`, `ex`, `nano`,
  `emacs`, `ed`, including a path in `-c`), `find -delete`, a glob, a `cd` or a link. A copy, sync or extraction
  that merges a folder's contents into a folder holding guarded files is denied (`cp -r x/. .`, `rsync -a x/ ./`,
  `ditto x .`, `tar -x` or `unzip` without `-C` elsewhere). `xargs`, `parallel` or `find -exec` handing computed
  words to a writer is denied. Any other program is denied when one of its words names a guarded file
  (`oxfmt --write .claude/settings.json`), except a read-only check (`oxfmt --check`, `prettier --check`, `oxlint`
  and `eslint` without `--fix`, `cspell`). Writing, copying, moving or linking a file named `node` (or `node.exe`)
  outside `node_modules` is denied: one earlier on `PATH` would run instead of node. Setting `BASH_ENV`, `ZDOTDIR`
  or a file-valued `ENV` is denied. Removing `/`, a top-level folder, home, a folder above it or directly in it, the
  project or a parent of it, a `.git` or anything inside `.git` other than a `*.lock` file is denied.
- Inline code: code given to `node -e|-p`, `bun -e`, `deno eval`, `python3 -c`, `perl -e`, `ruby -e`, `php -r` or
  `osascript -e`, or on stdin to `node`, `python3` or `osascript` (a here document or string), is denied when it
  names a deploy or secret verb, a secret file, a secret variable (`process.env.GITHUB_TOKEN`) or a guarded file or
  folder (`.claude`, `.agents`, `.opencode`, `.git/`, lefthook, the startup files, `mise.toml`). JavaScript that runs
  a process, writes or removes files, reads the whole environment (`process.env` itself; one named variable such as
  `process.env.CI` passes), opens the network, evaluates code or imports anything but a builtin or a relative JSON
  file asks; read-only code passes. Code read from a pipe or a file on stdin asks.
- Patches: `git apply`, `git am` and `patch` read the patch file they name (or a here document) and are denied when
  a header names a guarded or secret file; a patch from a pipe, or from a file the guard cannot read yet, asks.
  `--check`, `--stat` and `--dry-run` pass.
- Asks: a change to the git hook and commit check configuration (`lefthook.yml`, `.lefthook/`, the commitlint
  configuration) and to mise's (`mise.toml`, `.tool-versions`, `mise use`, `mise set`) goes to the owner; a mise
  change that sets `NODE_OPTIONS`, `_.source` or a `path:` entry is denied.
- Deploys by another name: `stackra db migrate` against production is denied in every wrapper, and a task runner
  (`pnpm`, `npm`, `yarn`, `bun`, `turbo`, `make`, `just`, `task`, `nx`, `mise run`) running a script or task named
  `deploy`, `release` or `promote` (or with one of them as a `:`, `_` or `-` part) is denied.
- Package scripts: a `package.json` change and a package manager run in the same call are denied. The guard follows
  `pnpm run <script>` through the root `package.json`, but it does not read lifecycle scripts (`postinstall`,
  `prepare`, `pretest` and the like) or a dependency's scripts: `pnpm install` runs them unread.
- Not yet (the owner's hook change, STA-2146): the guard does not deny `sops` or a direct `secrets-exec.mjs` in any
  form. The permission rules above deny their plain forms.
- Reads with the file tools (Read, Grep, Glob) are not hooked: the settings' and `opencode.jsonc`'s read denies are the
  only check on them.
- Not covered:
  - a program that finds the path itself: a script file (`python3 fix.py`, `node scripts/x.mjs`), a script
    written in one call and run in the next, or inline code that builds a guarded name (`'.cla' + 'ude'`);
  - inline code in other languages that runs a process or writes, when it names no guarded path or deploy verb;
  - git commands that rewrite the work tree from other commits (`git merge`, `git cherry-pick`, `git rebase`,
    `git revert`, `git checkout <branch>`, `git switch`, `git read-tree -u`, `git checkout-index`);
  - a secret file read through a glob, a variable or a substitution (`cat .e*`, `cat "$F"`, `cat $(…)`);
  - a direct HTTP call or `ssh` to a host that deploys;
  - a `node` a package or version manager installs earlier on `PATH` (`npm i -g` of a package whose program is
    named `node`, `pnpm env use`, `mise use -g`, an earlier `PATH` entry the session already has);
  - a `NODE_OPTIONS` preload in the session's own environment (a debug terminal, `--import tsx`, or
    `launchctl setenv`), which runs before the guard and is not read;
  - lifecycle scripts, as above.
- The guard lives in project files, so it holds against mistakes, not against a determined agent: Claude Code watches
  settings live and any settings file can set `disableAllHooks`. A guard that survives agent edits belongs in managed
  settings, which a project cannot ship; the owner installs those on the machine.

### The Rules and the Guard Together

The agent guard denies these forms, which no deny rule in `.claude/settings.json` or `opencode.jsonc` matches:

- an environment listing inside `sh -c`, behind `mise exec --` or by an absolute path (`sh -c env`,
  `mise exec -- env`, `/usr/bin/env`, `/bin/ps eww`);
- a command that names the inbox in another letter case (`ls ~/Secrets-Inbox`);
- a write to `.dev.vars`, `.ci-env` or `.sentryclirc` whose target is quoted or sits inside `sh -c`
  (`cp x '.sentryclirc'`, `sh -c 'echo x > .ci-env'`), and a write to a target held in a variable (`cp x "$F"`).

Neither the deny rules nor the guard stop these forms, so the rule alone applies to them:

- `compgen -e` inside `sh -c`, `cd /proc/<pid>` followed by `cat environ`, and an interpreter one-liner in a language
  other than JavaScript that prints the environment (`python3 -c 'import os; print(os.environ)'`);
- the bare `sops <file>`, and `sops`'s decrypt forms inside `sh -c` or by an absolute path
  (`sh -c 'sops -d x'`, `/opt/homebrew/bin/sops -d x`);
- a glob that reaches the inbox from home (`ls ~/Secret*`), a home search whose root is not the last word
  (`grep -r TOKEN ~ --include=x`) or is an absolute path (`find /Users/<name> …`), and `du`, `cp -r`, `tar`, `rsync`
  or `zip` of home;
- a write to `.dev.vars`, `.ci-env` or `.sentryclirc` through a glob target (`cp x .dev.v*`);
- `node …bot-token.mjs`, and `node …secrets-import.mjs … --confirm`, behind `pnpm exec` or `mise exec --` in
  Claude Code (the `Bash(pnpm *)` and `Bash(mise *)` allows match them), and `mise exec -- node …bot-token.mjs` in
  OpenCode.

## Enforcement

Each article below is bound to a check:

1. **Secrets never in git** → `gitleaks` pre-commit + CI scan; `figentra/secrets` holds ciphertext only
2. **No .env files** → the `Edit(//**/.env)` and `Edit(//**/.env.*)` denies in `.claude/settings.json` (OpenCode
   `edit` `*.env`, `*.env.*`) and the agent guard (`.agents/hooks/guard.mjs`)
3. **CI secrets from OIDC** → the `secrets-decrypt` action (Workload Identity), grants in `estate/secret-callers.mjs`
4. **Production values reach runtimes by runway sync** (ADR 0173, decision 1) from the decrypted scope, and values are
   written only through `pnpm secrets:put`, `secrets:import`, `secrets:generate` and `secrets:rotate` (ADR 0257,
   ADR 0525). Review checks the sync, not a manual copy.
5. **Nobody reads a value; writes are blind** → the scripts' tests, which assert no canary value reaches output, audit
   log or argv; the `Read` and `Edit` denies on `~/Secrets-inbox/**` and `~/.stackra/secrets-confirm.key`, and the
   agent guard's inbox rules

## Setup

1. Install sops: `mise install` (pinned in `mise.toml`, ADR 0027)
2. Sign in once as the owner's Google account: `gcloud auth application-default login`
3. Clone `figentra/secrets` to `~/.stackra/secrets`; it holds only encrypted files
4. Add a token with `pnpm secrets:put NAME --scope agents`, never by hand
5. Run the pnpm script that names it (`pnpm bot:gh`, `pnpm linear`); `pnpm doctor` checks steps 1 to 3

## See Also

- Constitution: secrets (laws)
- ADR-0525: SOPS files keyed by Cloud KMS replace Infisical
- ADR-0173: runway syncs production secrets into the runtimes (supersedes ADR-0009)
- Runbook: secrets (scopes, rotation)
