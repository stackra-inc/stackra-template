<!--
Stackra file contract:
Purpose: the front page of an app made by `stackra create`: its name and description, a block saying it is built with Stackra (the unmodified Stackra banner from .github/assets/brand/, its versions and an introduction; the app's owner may delete it), what it holds, how to start it, and every package.json script by group (a test holds the two equal).
Boundary: orientation only; the rules are AGENTS.md and the framework is the Stackra docs.
Runtime: none (documentation)
Governing contract: Stackra ADR 0515 (the starter's internal profile)
-->

# acme-platform

A [Stackra](https://docs.stackra.figentra.com) app: one service with two modules, with Figentra's
own setup: code owners, the product deploy workflow and the agent setup in `.agents/`. It is yours:
rename, replace or delete anything here.

<!-- Built with Stackra: start. Delete from here to the end marker to drop this block. -->

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/assets/brand/readme-banner-dark.png" />
    <img src=".github/assets/brand/readme-banner-light.png" alt="Stackra. One backend, every surface." width="100%" />
  </picture>
</p>

<p>
  <a href="https://docs.stackra.figentra.com"><img alt="Built with Stackra" src="https://img.shields.io/badge/built%20with-Stackra-1A2026" /></a>
  <a href="pnpm-workspace.yaml"><img alt="Stackra CLI 0.34.0" src="https://img.shields.io/badge/Stackra%20CLI-0.34.0-647282" /></a>
  <a href="mise.toml"><img alt="Node 24" src="https://img.shields.io/badge/Node-24-647282" /></a>
  <a href="mise.toml"><img alt="pnpm 12" src="https://img.shields.io/badge/pnpm-12-647282" /></a>
  <a href="pnpm-workspace.yaml"><img alt="TypeScript 7" src="https://img.shields.io/badge/TypeScript-7-647282" /></a>
</p>

**About Stackra.** One backend, every surface. Stackra is a TypeScript framework for products that
ship one backend to many surfaces: you write the behaviour once, in services, and `stackra gen`
derives the endpoints, the wiring and a typed client for each surface. Learn it in the
[Stackra docs](https://docs.stackra.figentra.com).

<sub>This block says the app is built with Stackra. Delete it, or put your own brand here, when you
like; the Stackra mark may be shown only unmodified (see `.github/assets/NOTICE`).</sub>

<!-- Built with Stackra: end -->

## Start

Runs on macOS, Linux and Windows through WSL 2 (native Windows is not supported). The machine needs
[mise](https://mise.jdx.dev), activated in your shell so `node` and `pnpm` are the versions
`mise.toml` pins, and Docker: `pnpm dev` runs Postgres in a container, and the integration tests run
on Postgres in Docker.

`stackra create` has already installed the dependencies, run `stackra gen`, the type check and the
tests, and made the first commit. It installs before it runs `git init`, so the git hooks are not
there yet. Then:

```bash
mise trust && mise install   # node, pnpm and the tools mise.toml pins
pnpm exec lefthook install   # once: the git hooks (secret scan, format, spelling, commit message)
pnpm run doctor              # checks this machine for what the app needs
pnpm dev                     # the API on this machine
```

In a fresh clone of this repository, run `pnpm install` instead of the lefthook line: it installs
the dependencies, the git hooks and `.mcp.json`.

The hooks always run this app's own lefthook: the workspace install, or, in a git worktree with no
workspace install, the version `mise.toml` pins (`.github/scripts/lefthook.sh`, named by the
`lefthook:` key of `lefthook.yml`). They never run a `lefthook` (or a similar tool) found on `PATH`.
When neither is there, the hook stops and says to run `pnpm install` or `mise install`.

This app has no web console yet: Stackra will serve the console from a published shell in a later
version. Until then `pnpm dev` serves the API: every service behind <http://localhost:4000>
(`runway.yaml`, `environments.dev.infra.gateway`), and it signs you in on this machine with a local
token: `services/example/README.md` shows a call to the `notes` routes.

## What is here

| Path                           | What it is                                                                           |
| ------------------------------ | ------------------------------------------------------------------------------------ |
| `services/example`             | the example service; its `notes` module is the pattern to copy                       |
| `runway.yaml`                  | the product key, the environments and where each one runs                            |
| `pnpm-workspace.yaml`          | the members and the catalogs: every version is pinned there                          |
| `mise.toml`                    | the toolchain: node, pnpm and the tools the hooks and the gate run                   |
| `AGENTS.md`                    | what a coding agent reads first: this app's facts, commands and rules                |
| `.mcp.yaml`                    | the MCP servers for coding agents; `pnpm install` renders `.mcp.json`                |
| `.github/workflows/ci.yml`     | the Quality Gate, on every pull request and every push to `main`                     |
| `.github/workflows/deploy.yml` | Figentra's product publish: web surfaces and mobile apps, which this app has none of |
| `.agents/`                     | the coding agents' rules and skills; `AGENTS.md` indexes the rules                   |

## Commands

Every script in `package.json`, by what it is for. Run each from the repository root.

### Run

| Command      | What it does                                                             |
| ------------ | ------------------------------------------------------------------------ |
| `pnpm dev`   | runs the API on this machine while you work, after a quick machine check |
| `pnpm build` | builds each member's deployable output; CI runs it on every pull request |

### Generate

| Command                                   | What it does                                                                    |
| ----------------------------------------- | ------------------------------------------------------------------------------- |
| `pnpm new <kind> <name> --scope @<scope>` | adds a member named `@<scope>/<name>` (a service `@<scope>/service-<name>`)     |
| `pnpm gen`                                | regenerates the manifests, the wiring and the clients; run it after each change |
| `pnpm gen:check`                          | fails when the generated files are stale, writing nothing; CI runs it           |
| `pnpm structure`                          | prints where each kind of file goes; read it before you add a folder            |

`@<scope>` is the scope of this app's package names (see `services/example/package.json`). Without
`--scope`, `stackra new` names the member after the product key in `runway.yaml`, in another scope.

### Quality

| Command             | What it does                                                                                 |
| ------------------- | -------------------------------------------------------------------------------------------- |
| `pnpm verify`       | the gate: format, lint, typecheck, test, build, gen check and validate; run it before a push |
| `pnpm validate`     | checks the config, structure, docs and catalogues without running code; CI runs it           |
| `pnpm typecheck`    | type-checks every member without building it; CI runs it                                     |
| `pnpm lint`         | lints every member with oxlint; CI runs it                                                   |
| `pnpm lint:root`    | lints the files no member owns (`.github/scripts`, `.agents`); CI runs it                    |
| `pnpm format`       | formats every file with oxfmt; run it when the format check fails                            |
| `pnpm format:check` | lists the files that are not formatted and changes none                                      |
| `pnpm spell`        | spell-checks the docs, code and config; add real words to `cspell.config.yaml`               |
| `pnpm secrets:scan` | scans the whole git history for secrets; run it before you share the repository              |

CI also scans the dependencies with OSV-Scanner. A new app ignores no advisory, so it has no
`osv-scanner.toml`; fix an advisory first (a catalog bump or an override in `pnpm-workspace.yaml`),
and when one must wait, create that file next to `pnpm-lock.yaml` with one entry per advisory:

```toml
[[IgnoredVulns]]
id = "<advisory id>"
ignoreUntil = <YYYY-MM-DD>
reason = "<the package that pulls it in, and why the fix waits>"
```

### Tests

| Command              | What it does                                                                 |
| -------------------- | ---------------------------------------------------------------------------- |
| `pnpm test`          | runs every member's unit tests; CI runs them                                 |
| `pnpm test:int`      | runs the integration tests on Postgres in Docker; CI runs them               |
| `pnpm test:coverage` | the unit tests with coverage; runs nothing yet, as no member defines it      |
| `pnpm test:e2e`      | the end-to-end tests of a built app; runs nothing yet, as no member has them |

### Database

| Command           | What it does                                                                                            |
| ----------------- | ------------------------------------------------------------------------------------------------------- |
| `pnpm db:diff`    | compares the models with the schema the migrations build, with no database; run it after a model change |
| `pnpm db:migrate` | applies the services' pending migrations; run it after you add or pull one                              |
| `pnpm db:seed`    | runs the seeders, skipping unchanged ones; run it to fill a fresh database                              |

### Maintenance

| Command           | What it does                                                                                 |
| ----------------- | -------------------------------------------------------------------------------------------- |
| `prepare`         | runs by itself on `pnpm install`: the git hooks and `.mcp.json`; never run it by hand        |
| `pnpm run doctor` | checks this machine and how to fix what is missing (`run`: `pnpm doctor` is pnpm's own)      |
| `pnpm clean`      | deletes the build output and caches, `.stackra/` too; run `pnpm gen` after it                |
| `npm run sbom`    | writes the bill of materials, `sbom.cdx.json`, when asked (`npm`: `pnpm sbom` is pnpm's own) |

## Deploy

`runway.yaml` says where each environment runs. Set your own accounts there, then deploy with
`pnpm exec stackra deploy` (its `--help` lists the options); the
[Stackra docs](https://docs.stackra.figentra.com) cover each target. `.github/workflows/deploy.yml`
does not deploy this app yet. It runs on each push to `main` (dev and staging) and on a manual run
approved in the `production` GitHub environment, but its two commands are the product build and the
product deploy (`--product`). Those publish only the web surfaces and mobile apps in the `surfaces:`
and `mobile:` blocks of `runway.yaml`, and this app has neither, so the service does not ship. What
is missing is a step that runs the deploy without `--product` (`--env <environment>`): it ships
every target `runway.yaml` names for that environment (the service). The workflow's header names the
secrets it reads.

## Licence

No licence is granted yet: `package.json` says `UNLICENSED`, so the code stays yours alone. When you
choose a licence, add a `LICENSE` file and set `license` in `package.json`.
