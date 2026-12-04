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

<p>
  <a href="https://docs.stackra.figentra.com">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset=".github/assets/brand/stackra-horizontal.dark.en.svg" />
      <img src=".github/assets/brand/stackra-horizontal.light.en.svg" alt="Stackra" height="32" />
    </picture>
  </a>
</p>

<p>
  <a href="https://docs.stackra.figentra.com"><img alt="Built with Stackra" src="https://img.shields.io/badge/built%20with-Stackra-1A2026" /></a>
  <a href="pnpm-workspace.yaml"><img alt="Stackra CLI 0.33.0" src="https://img.shields.io/badge/Stackra%20CLI-0.33.0-647282" /></a>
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
mise install                 # node, pnpm, gitleaks, maestro, encore, eas-cli, pinned
pnpm install                 # dependencies, git hooks (lefthook) and .mcp.json (`stackra mcp sync`)
pnpm gen && pnpm dev         # generate .stackra/ and run every member
pnpm verify                  # the gate CI runs
```

It runs on macOS, Linux and Windows through WSL 2 (native Windows is not supported: run
`wsl --install`, then work inside the Linux distribution, with the repository under `~/`, not
`/mnt/c`). `stackra doctor` checks it first.

`pnpm verify` is the full check: CI and the gate run the same command.

Every change is a branch and a pull request; nothing lands on `main` directly.

Every branch and pull request carries a Linear `STA-` key.

| Step                          | Command                                                             |
| ----------------------------- | ------------------------------------------------------------------- |
| Start a worktree for an issue | `git worktree add .claude/worktrees/<name> -b <branch> origin/main` |
| Check the branch              | `pnpm verify`                                                       |
| Land the pull request         | merged once the Quality Gate is green and the review is in          |
| Remove the worktree           | `git worktree remove .claude/worktrees/<name>`                      |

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
