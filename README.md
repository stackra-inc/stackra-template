<!--
Stackra file contract:
Purpose: the template repository's front page: what Stackra is, how to create an app from this template, what the template holds and how to work on it.
Boundary: orientation only; the rules are AGENTS.md, the guide is docs/template-guide.md and the framework is the Stackra docs. The full profile's README is derived from this page (.github/scripts/starter-overlays.mjs); every version a badge states is held to its source by .github/scripts/__tests__/readme-badges.test.mjs.
Runtime: none (documentation)
Governing contract: Stackra ADR 0515 (the starter and its profiles); ADR 0441 (the product shape)
-->

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/assets/brand/readme-banner-dark.png" />
    <img src=".github/assets/brand/readme-banner-light.png" alt="Stackra. One backend, every surface." width="100%" />
  </picture>
</p>

<h1 align="center">Stackra template</h1>

<p align="center"><strong>One backend, every surface.</strong></p>

<p align="center">
  <a href="https://github.com/stackra-inc/stackra-template/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/stackra-inc/stackra-template/actions/workflows/ci.yml/badge.svg?branch=main" /></a>
  <a href="LICENSE"><img alt="Licence MIT" src="https://img.shields.io/badge/licence-MIT-647282" /></a>
  <a href="pnpm-workspace.yaml"><img alt="Stackra CLI 0.36.1" src="https://img.shields.io/badge/Stackra%20CLI-0.36.1-1A2026" /></a>
  <a href="mise.toml"><img alt="Node 24" src="https://img.shields.io/badge/Node-24-647282" /></a>
  <a href="mise.toml"><img alt="pnpm 12" src="https://img.shields.io/badge/pnpm-12-647282" /></a>
  <a href="pnpm-workspace.yaml"><img alt="TypeScript 7" src="https://img.shields.io/badge/TypeScript-7-647282" /></a>
  <a href="https://www.conventionalcommits.org"><img alt="Conventional Commits" src="https://img.shields.io/badge/commits-conventional-647282" /></a>
</p>

Stackra is a TypeScript framework for products that ship one backend to many surfaces. You write the
behaviour once, in services, and `stackra gen` derives the endpoints, the wiring and a typed client
for each surface: web, PWA, desktop and mobile. It is pre-release, published to the Stackra
registry.

This repository is the Stackra template: the files `stackra create` copies into a new app, and the
place the starter is maintained. Start here to create a product on Stackra, or to work on the
starter itself.

## What it is

You declare behaviour as kind classes (actions, queries, models, events, routes), each extending the
base of its kind in the folder of its kind, and `stackra gen` derives the rest: the identities, the
dependency wiring, the HTTP and MCP endpoints, typed clients for every consumer, the runtime entries
and the tool configs for web, PWA, desktop and mobile.

The full guide (the programming model, the tree, which file owns which fact, how each member kind is
created, the test layout and what to replace) is [docs/template-guide.md](docs/template-guide.md).

## Status

**In progress**: the lean starter; `catalog:stackra` pins its `@stackra/*` version.

The states: **Live** (serving customers), **In progress** (being built), **Planned** (no build yet).

## Quick start

Create an app with the Stackra CLI. The `@stackra` packages are published to the Stackra registry
(Stackra ADR 0453), so map the scope once, then run `create`:

```sh
npm config set @stackra:registry https://npm.stackra.figentra.com/
npx @stackra/cli@0.36.1 create my-app   # asks the name, scope and edition; writes, installs, tests
```

`create` runs `stackra doctor` before it writes anything and names what the machine lacks (it runs
on macOS, Linux and Windows through WSL 2). It then writes the app, installs it, runs `stackra gen`,
the type check and the tests, and makes the first commit. The app's own README says what to run
next.

Pick a profile with `--profile` (below, `stackra create` stands for the `npx` command above):

| Profile             | Command                                    | For                                                                                                                            |
| ------------------- | ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------ |
| `minimal` (default) | `stackra create my-app`                    | a team that owns its app: one service with its `notes` module, the toolchain and one Quality Gate workflow; no web console yet |
| `internal`          | `stackra create my-app --profile internal` | an app Figentra builds and runs itself: the minimal app with Figentra's code owners, deploy workflow and agent setup           |
| `full`              | `stackra create my-app --profile full`     | a Figentra product repository: this whole template                                                                             |

## What you get

This repository is the **lean starter** for a product repository, in the programming model v3.1: the
root config, one example service and one example package. It is a starting point, not a sample
product. The example service holds two modules: `notes`, a tenant-owned resource (create, get, list,
update, delete) with its row-level policy, permissions, a required idempotency key on create and its
isolation tests, the golden path to copy; and `compliance`, the legal hold, subject hold and subject
salt drivers its privacy wiring needs. The tool presets are the core `@stackra/*-config` packages,
from `catalog:stackra`. Products ship packages and add apps only when they need one (ADR 0441).
Nothing generated is committed: `.stackra/` is gitignored and `stackra gen` writes it. The
placeholder product is **Acme** (`product.key: acme` in `runway.yaml`).

| Path                               | What it holds                                                                   |
| ---------------------------------- | ------------------------------------------------------------------------------- |
| `services/example`                 | the example service, with the `notes` module                                    |
| `packages/application/example`     | the example package, with console, native and landing entries                   |
| `assets/`                          | brand, mobile, store, landing and lang sources (ADR 0441)                       |
| `runway.yaml`, `stackra.lock.yaml` | product key, infrastructure and topology; pinned external producer manifests    |
| `stackra.starter.yaml`, `starter/` | the starter profiles `stackra create` reads, and the minimal profile's overlays |

Each member's package name is in its `package.json`. To make an app from it your own, replace the
example identity (see [Make it yours](docs/template-guide.md#make-it-yours)), then rename or delete
the examples (see
[How each member kind is created](docs/template-guide.md#how-each-member-kind-is-created)).

### Starter profiles

`stackra create` (Stackra ADR 0515) writes a new app from this template, published on each release
as `@stackra/starter` at the `@stackra/*` version it pins. `stackra.starter.yaml` names three
profiles, all filters over this one tree:

- **minimal** (the default): an app that belongs to whoever creates it. The example service with its
  `notes` module and no web console yet (Stackra will serve the console from a published shell in a
  later version), the root toolchain and one Quality Gate workflow; no example package, mobile or
  store assets, and none of Figentra's own setup (code owners, the deploy, release and catalog
  workflows, the registry-token action, the agent personas and process rules, Figentra's registry
  scopes and MCP servers). The profile also leaves out what a project adds when it needs it: a
  licence, the contribution and security policies, changesets, the issue and pull request templates,
  the branch ruleset and the lock of external manifests. Its root `runway.yaml`, `README.md`,
  `package.json` and the other replaced root files come from `starter/minimal/`;
  `node .github/scripts/starter-overlays.mjs` derives most of them from their root file.
- **internal** (opt in: `stackra create --profile internal`): the minimal app with Figentra's own
  setup kept, for an app Figentra builds and runs itself. Of `docs/` it gets the programming model
  and testing guides, not the template guide.
- **full**: the whole template, the Figentra product shape with that setup. It has no app member:
  its web and mobile surfaces come from the `surfaces` and `mobile` blocks of the root
  `runway.yaml`.

Each carries a root `runway.yaml` that Runway reads the same way. `create` renames `acme` and the
example scopes to the app's name, scope and product key (the `rename` list in the same file).

> **The path says the kind, the base class is the kind, the type gives the shape, and the names give
> identity.** Actions are the only behaviour; gen derives the identities, locks them in
> `stackra.manifest.json` and writes the wiring, the entries and the tool configs.

The full annotated tree, the reading order and the package map are in the
[template guide](docs/template-guide.md#tree); the grammar and rules are in [AGENTS.md](AGENTS.md).
The bundled Stackra brand images, fonts and paid-licence code are excluded from the MIT licence: see
[NOTICE](NOTICE).

## Development

To work on the template itself, clone this repository, then run:

```sh
mise install                 # the tools mise.toml pins, node and pnpm among them
pnpm install                 # dependencies, git hooks (lefthook) and .mcp.json (`stackra mcp sync`)
pnpm gen && pnpm dev         # generate .stackra/ and run every member
pnpm verify                  # the gate CI runs
```

It runs on macOS, Linux and Windows through WSL 2 (native Windows is not supported: run
`wsl --install`, then work inside the Linux distribution, with the repository under `~/`, not
`/mnt/c`). `stackra doctor` checks it first.

`pnpm verify` is the full check: CI and the gate run the same command.

The git hooks always run this repository's own lefthook: the workspace install, or, in a worktree
with no workspace install, the version `mise.toml` pins (`.github/scripts/lefthook.sh`, named by the
`lefthook:` key of `lefthook.yml`). They never fall back to a `lefthook` (or a similar tool) found
on `PATH`. When neither is there, the hook stops and says to run `pnpm install` or `mise install`.

Every change is a branch and a pull request; nothing lands on `main` directly.

Every branch and pull request carries a Linear `STA-` key.

| Step                          | Command                                                             |
| ----------------------------- | ------------------------------------------------------------------- |
| Start a worktree for an issue | `git worktree add .claude/worktrees/<name> -b <branch> origin/main` |
| Check the branch              | `pnpm verify`                                                       |
| Land the pull request         | merged once the Quality Gate is green and the review is in          |
| Remove the worktree           | `git worktree remove .claude/worktrees/<name>`                      |

### Commands

Every script in the root `package.json`, by what it is for. Run each from the repository root.

#### Run

| Command      | What it does                                                             |
| ------------ | ------------------------------------------------------------------------ |
| `pnpm dev`   | runs the API on this machine while you work, after a quick machine check |
| `pnpm build` | builds each member's deployable output; CI runs it on every pull request |

#### Generate

| Command                  | What it does                                                                         |
| ------------------------ | ------------------------------------------------------------------------------------ |
| `pnpm new <kind> <name>` | adds a member the way the examples were made; run it for each new service or package |
| `pnpm gen`               | regenerates the manifests, the wiring and the clients; run it after each change      |
| `pnpm gen:check`         | fails when the generated files are stale, writing nothing; CI runs it                |
| `pnpm structure`         | prints where each kind of file goes; read it before you add a folder                 |

#### Quality

| Command             | What it does                                                                                                                                                               |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm verify`       | the gate: format, lint, typecheck, test, build, gen check and validate; run it before a push                                                                               |
| `pnpm validate`     | checks the config, structure, docs and catalogues without running code, then that the examples still match `stackra new` (`.github/scripts/example-drift.mjs`); CI runs it |
| `pnpm typecheck`    | type-checks every member without building it; CI runs it                                                                                                                   |
| `pnpm lint`         | lints every member with oxlint; CI runs it                                                                                                                                 |
| `pnpm lint:root`    | lints the files no member owns (`.github/scripts`, `.agents`, `.opencode`); CI runs it                                                                                     |
| `pnpm format`       | formats every file with oxfmt; run it when the format check fails                                                                                                          |
| `pnpm format:check` | lists the files that are not formatted and changes none                                                                                                                    |
| `pnpm spell`        | spell-checks the docs, code and config; add real words to `cspell.config.yaml`                                                                                             |
| `pnpm secrets:scan` | scans the whole git history for secrets; run it before you share the repository                                                                                            |

#### Tests

| Command              | What it does                                                                 |
| -------------------- | ---------------------------------------------------------------------------- |
| `pnpm test`          | runs every member's unit tests; CI runs them                                 |
| `pnpm test:int`      | runs the integration tests on Postgres in Docker; CI runs them               |
| `pnpm test:coverage` | the unit tests with coverage; runs nothing yet, as no member defines it      |
| `pnpm test:e2e`      | the end-to-end tests of a built app; runs nothing yet, as no member has them |

#### Database

| Command           | What it does                                                                                            |
| ----------------- | ------------------------------------------------------------------------------------------------------- |
| `pnpm db:diff`    | compares the models with the schema the migrations build, with no database; run it after a model change |
| `pnpm db:migrate` | applies the services' pending migrations; run it after you add or pull one                              |
| `pnpm db:seed`    | runs the seeders, skipping unchanged ones; run it to fill a fresh database                              |

#### Maintenance

| Command                 | What it does                                                                                                   |
| ----------------------- | -------------------------------------------------------------------------------------------------------------- |
| `prepare`               | runs by itself on `pnpm install`: the git hooks and `.mcp.json`; never run it by hand                          |
| `pnpm run doctor`       | checks this machine and how to fix what is missing (`run`: `pnpm doctor` is pnpm's own)                        |
| `pnpm clean`            | deletes the build output and caches, `.stackra/` too; run `pnpm gen` after it                                  |
| `pnpm changeset`        | records a change for the next release; add one in each pull request that ships                                 |
| `pnpm changeset:status` | lists the changes waiting for the next release                                                                 |
| `npm run sbom`          | writes the bill of materials, `sbom.cdx.json`; the release workflow runs it (`npm`: `pnpm sbom` is pnpm's own) |

## Docs

- **Stackra docs**: <https://docs.stackra.figentra.com>
- **Template guide**: [docs/template-guide.md](docs/template-guide.md)
- **Agent rules**: [AGENTS.md](AGENTS.md)

## Release and changelog

Every change that ships carries a changeset in `.changeset/`.

Merging the version pull request that Changesets opens cuts the release.

The notes are in [Releases][releases] and in each package's `CHANGELOG.md`.

[releases]: https://github.com/stackra-inc/stackra-template/releases

## Security

Report a vulnerability privately, as the [security policy](SECURITY.md) describes.

Never report one in a public issue or pull request.

## Licence

Released under the MIT licence. See [LICENSE](LICENSE).

---

<p align="center"><sub>Stackra template is made by Figentra Technologies L.L.C · <a href="https://figentra.com">figentra.com</a></sub></p>
