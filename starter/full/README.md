<!--
Stackra file contract:
Purpose: the front page of a product repository made by `stackra create --profile full`: what it is, how to work on it, and its docs, release, security and licence.
Boundary: orientation only; the rules are AGENTS.md, the guide is docs/template-guide.md and the framework is the Stackra docs.
Runtime: none (documentation)
Governing contract: Stackra ADR 0515 (the starter's full profile); ADR 0441 (the product shape)
-->

# acme-platform

A Stackra product repository made by `stackra create --profile full`: services and packages, whose
web and mobile surfaces Runway builds from the root `runway.yaml`.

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
  <a href="LICENSE"><img alt="Licence MIT" src="https://img.shields.io/badge/licence-MIT-647282" /></a>
</p>

**About Stackra.** One backend, every surface. Stackra is a TypeScript framework for products that
ship one backend to many surfaces: you write the behaviour once, in services, and `stackra gen`
derives the endpoints, the wiring and a typed client for each surface. Learn it in the
[Stackra docs](https://docs.stackra.figentra.com).

<sub>This block says the app is built with Stackra. Delete it, or put your own brand here, when you
like; the Stackra mark may be shown only unmodified (see `.github/assets/NOTICE`).</sub>

<!-- Built with Stackra: end -->

## What it is

You declare behaviour as kind classes (actions, queries, models, events, routes), each extending the
base of its kind in the folder of its kind, and `stackra gen` derives the rest: the identities, the
dependency wiring, the HTTP and MCP endpoints, typed clients for every consumer, the runtime entries
and the tool configs for web, PWA, desktop and mobile.

The full guide (the programming model, the tree, which file owns which fact, how each member kind is
created, the test layout and what to replace) is [docs/template-guide.md](docs/template-guide.md).

## Status

**In progress**: this product; `catalog:stackra` pins its `@stackra/*` version.

The states: **Live** (serving customers), **In progress** (being built), **Planned** (no build yet).

## What you get

This repository is a product repository made from the Stackra lean starter, in the programming model
v3.1: the root config, one example service and one example package. It is a starting point, not a
sample product. The example service holds two modules: `notes`, a tenant-owned resource (create,
get, list, update, delete) with its row-level policy, permissions, a required idempotency key on
create and its isolation tests, the golden path to copy; and `compliance`, the legal hold, subject
hold and subject salt drivers its privacy wiring needs. The tool presets are the core
`@stackra/*-config` packages, from `catalog:stackra`. Products ship packages and add apps only when
they need one (ADR 0441). Nothing generated is committed: `.stackra/` is gitignored and
`stackra gen` writes it. The placeholder product is **Acme** (`product.key: acme` in `runway.yaml`).

| Path                               | What it holds                                                                |
| ---------------------------------- | ---------------------------------------------------------------------------- |
| `services/example`                 | the example service, with the `notes` module                                 |
| `packages/application/example`     | the example package, with console, native and landing entries                |
| `assets/`                          | brand, mobile, store, landing and lang sources (ADR 0441)                    |
| `runway.yaml`, `stackra.lock.yaml` | product key, infrastructure and topology; pinned external producer manifests |

Each member's package name is in its `package.json`. To make this repository your own, replace the
example identity (see [Make it yours](docs/template-guide.md#make-it-yours)), then rename or delete
the examples (see
[How each member kind is created](docs/template-guide.md#how-each-member-kind-is-created)).

> **The path says the kind, the base class is the kind, the type gives the shape, and the names give
> identity.** Actions are the only behaviour; gen derives the identities, locks them in
> `stackra.manifest.json` and writes the wiring, the entries and the tool configs.

The full annotated tree, the reading order and the package map are in the
[template guide](docs/template-guide.md#tree); the grammar and rules are in [AGENTS.md](AGENTS.md).
The bundled Stackra brand images, fonts and paid-licence code are excluded from the MIT licence: see
[NOTICE](NOTICE).

## Development

In this repository, or a fresh clone of it, run:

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

| Command             | What it does                                                                                 |
| ------------------- | -------------------------------------------------------------------------------------------- |
| `pnpm verify`       | the gate: format, lint, typecheck, test, build, gen check and validate; run it before a push |
| `pnpm validate`     | checks the config, structure, docs and catalogues without running code; CI runs it           |
| `pnpm typecheck`    | type-checks every member without building it; CI runs it                                     |
| `pnpm lint`         | lints every member with oxlint; CI runs it                                                   |
| `pnpm lint:root`    | lints the files no member owns (`.github/scripts`, `.agents`, `.opencode`); CI runs it       |
| `pnpm format`       | formats every file with oxfmt; run it when the format check fails                            |
| `pnpm format:check` | lists the files that are not formatted and changes none                                      |
| `pnpm spell`        | spell-checks the docs, code and config; add real words to `cspell.config.yaml`               |
| `pnpm secrets:scan` | scans the whole git history for secrets; run it before you share the repository              |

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

The notes are in each package's `CHANGELOG.md` and in this repository's GitHub releases.

## Security

Report a vulnerability privately, as the [security policy](SECURITY.md) describes.

Never report one in a public issue or pull request.

## Licence

Released under the MIT licence. See [LICENSE](LICENSE).
