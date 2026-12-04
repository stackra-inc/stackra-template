<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/assets/brand/readme-banner-dark.png" />
    <img src=".github/assets/brand/readme-banner-light.png" alt="Stackra. One backend, every surface." width="100%" />
  </picture>
</p>

<h1 align="center">Stackra template</h1>

<p align="center"><strong>The starting workspace for a new Stackra product (services and packages).</strong></p>

<p align="center">
  <a href="https://github.com/stackra-inc/stackra-template/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/stackra-inc/stackra-template/actions/workflows/ci.yml/badge.svg?branch=main" /></a>
  <a href="https://github.com/stackra-inc/stackra-template/releases/latest"><img alt="Release" src="https://img.shields.io/badge/release-latest-blue" /></a>
  <a href="https://github.com/stackra-inc/stackra-template/blob/main/LICENSE"><img alt="Licence: MIT" src="https://img.shields.io/badge/licence-MIT-green" /></a>
  <a href="https://github.com/stackra-inc/stackra-template#status"><img alt="Status: In progress" src="https://img.shields.io/badge/status-In%20progress-orange" /></a>
  <a href="https://docs.stackra.figentra.com"><img alt="Docs" src="https://img.shields.io/badge/docs-read-0a7bd6" /></a>
</p>

## What it is

Stackra is a TypeScript framework for products that ship one backend to many surfaces. You declare
behaviour as kind classes (actions, queries, models, events, routes), each extending the base of its
kind in the folder of its kind, and `stackra gen` derives the rest: the identities, the dependency
wiring, the HTTP and MCP endpoints, typed clients for every consumer, the runtime entries and the
tool configs for web, PWA, desktop and mobile.

This repository is the **lean starter** for a product repository, in the programming model v3.1: the
root config, one example service and one example package. It is a starting point, not a sample
product. The example service holds two modules: `notes`, a tenant-owned resource (create, get, list,
update, delete) with its row-level policy, permissions, a required idempotency key on create and its
isolation tests, the golden path to copy; and `compliance`, the legal hold, subject hold and subject
salt drivers its privacy wiring needs. `apps/console` is the web console of the minimal and internal
starter profiles, kept until the console shell line ships (owner's decision, 2026-12-04; see below).
The tool presets are the core `@stackra/*-config` packages, from `catalog:stackra`. Products ship
packages and add apps only when they need one (ADR 0441). Nothing generated is committed:
`.stackra/` is gitignored and `stackra gen` writes it. The placeholder product is **Acme**
(`product.key: acme` in `runway.yaml`).

The full guide (the programming model, the tree, which file owns which fact, how each member kind is
created, the test layout and what to replace) is [docs/template-guide.md](docs/template-guide.md).

## Status

**In progress**: the lean starter; `catalog:stackra` pins its `@stackra/*` version.

The states: **Live** (serving customers), **In progress** (being built), **Planned** (no build yet).

## Quick start

Runs on macOS, Linux and Windows through WSL 2 (native Windows is not supported: run
`wsl --install`, then work inside the Linux distribution, with the repository under `~/`, not
`/mnt/c`). `stackra doctor` checks it first.

1. Click **Use this template** on GitHub, then clone your new repository.
2. Run:

   ```sh
   mise install                 # node, pnpm, gitleaks, maestro, encore, eas-cli, pinned
   pnpm install                 # dependencies, git hooks (lefthook) and .mcp.json (`stackra mcp sync`)
   pnpm gen && pnpm dev         # generate .stackra/ and run every member
   pnpm verify                  # the gate CI runs
   ```

3. Replace the example identity, see [Make it yours](docs/template-guide.md#make-it-yours), then
   rename or delete the examples (see
   [How each member kind is created](docs/template-guide.md#how-each-member-kind-is-created)).

## Architecture at a glance

| Path                               | What it holds                                                                   |
| ---------------------------------- | ------------------------------------------------------------------------------- |
| `services/example`                 | the example service, with the `notes` module                                    |
| `packages/application/example`     | the example package, with console, native and landing entries                   |
| `apps/console`                     | the web console of the minimal and internal profiles                            |
| `assets/`                          | brand, mobile, store, landing and lang sources (ADR 0441)                       |
| `runway.yaml`, `stackra.lock.yaml` | product key, infrastructure and topology; pinned external producer manifests    |
| `stackra.starter.yaml`, `starter/` | the starter profiles `stackra create` reads, and the minimal profile's overlays |

Each member's package name is in its `package.json`.

### Starter profiles

`stackra create` (Stackra ADR 0515) writes a new app from this template, published on each release
as `@stackra/starter` at the `@stackra/*` version it pins. `stackra.starter.yaml` names three
profiles, all filters over this one tree:

- **minimal** (the default): an app that belongs to whoever creates it. The web console
  (`apps/console`), the example service with its `notes` module, the root toolchain and one Quality
  Gate workflow; no example package, mobile or store assets, and none of Figentra's own setup (code
  owners, the deploy, release and catalog workflows, the registry-token action, the agent personas
  and process rules, Figentra's registry scopes and MCP servers). The profile also leaves out what a
  project adds when it needs it: a licence, the contribution and security policies, changesets, the
  issue and pull request templates, the branch ruleset and the lock of external manifests. Its root
  `runway.yaml`, `README.md`, `package.json` and the other replaced root files come from
  `starter/minimal/`; `node .github/scripts/starter-overlays.mjs` derives most of them from their
  root file.
- **internal** (opt in: `stackra create --profile internal`): the minimal app with Figentra's own
  setup kept, for an app Figentra builds and runs itself.
- **full**: the whole template but `apps/`, the Figentra product shape with that setup. It has no
  app member: its web and mobile surfaces come from the `surfaces` and `mobile` blocks of the root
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

```bash
pnpm install
pnpm verify
```

`pnpm verify` is the full check: CI and the gate run the same command.

Every change is a branch and a pull request; nothing lands on `main` directly.

Every branch and pull request carries a Linear `STA-` key.

| Step                          | Command                                                             |
| ----------------------------- | ------------------------------------------------------------------- |
| Start a worktree for an issue | `git worktree add .claude/worktrees/<name> -b <branch> origin/main` |
| Check the branch              | `pnpm verify`                                                       |
| Land the pull request         | merged once the Quality Gate is green and the review is in          |
| Remove the worktree           | `git worktree remove .claude/worktrees/<name>`                      |

## Docs and playground

- **Docs**: <https://docs.stackra.figentra.com>

## Release and changelog

Every change that ships carries a changeset in `.changeset/`.

Merging the version pull request that Changesets opens cuts the release.

The notes are in [Releases][releases] and in each package's `CHANGELOG.md`.

[releases]: https://github.com/stackra-inc/stackra-template/releases

## Security

Report a vulnerability privately, as the [security policy][security] describes.

Never report one in a public issue or pull request.

[security]: https://github.com/stackra-inc/stackra-template/security/policy

## Licence

Released under the MIT licence. See [LICENSE](LICENSE).

---

<p align="center"><sub>Stackra template is made by Figentra Technologies L.L.C · <a href="https://figentra.com">figentra.com</a></sub></p>
