<!--
Stackra file contract:
Purpose: the front page of an app made by `stackra create`: what it holds, how to start it and the commands.
Boundary: orientation only; the rules are AGENTS.md and the framework is the Stackra docs.
Runtime: none (documentation)
Governing contract: Stackra ADR 0515 (the starter's minimal profile)
-->

# acme-platform

A [Stackra](https://docs.stackra.figentra.com) app: a web console and one service with two modules.
It is yours: rename, replace or delete anything here.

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
pnpm dev                     # the console and the API on this machine
```

In a fresh clone of this repository, run `pnpm install` instead of the lefthook line: it installs
the dependencies, the git hooks and `.mcp.json`.

`pnpm dev` serves the console at <http://localhost:3710> (`apps/console/runway.yaml`) and every
service behind <http://localhost:4000>, with the Encore dev dashboard at <http://localhost:9400>
(`runway.yaml`, `environments.dev.infra.gateway`). The pinned Stackra CLI has no local sign-in yet:
`services/example/README.md` says what that means for calling the `notes` routes.

## What is here

| Path                       | What it is                                                              |
| -------------------------- | ----------------------------------------------------------------------- |
| `apps/console`             | the web console: the panel shell that renders what the services declare |
| `services/example`         | the example service; its `notes` module is the pattern to copy          |
| `runway.yaml`              | the app's name, product key and dev ports; no deploy settings yet       |
| `pnpm-workspace.yaml`      | the members and the catalogs: every version is pinned there             |
| `mise.toml`                | the toolchain: node, pnpm and the tools the hooks and the gate run      |
| `AGENTS.md`                | what a coding agent reads first: this app's facts, commands and rules   |
| `.mcp.yaml`                | the Stackra MCP server for coding agents                                |
| `.github/workflows/ci.yml` | the Quality Gate, on every pull request and every push to `main`        |

## Commands

| Command                                   | What it does                                                                |
| ----------------------------------------- | --------------------------------------------------------------------------- |
| `pnpm dev`                                | runs the console and the API on this machine                                |
| `pnpm new <kind> <name> --scope @<scope>` | adds a member named `@<scope>/<name>` (a service `@<scope>/service-<name>`) |
| `pnpm gen`                                | regenerates the manifests, the wiring and the clients after a change        |
| `pnpm verify`                             | format, lint, typecheck, test, build, gen check and validate: the gate      |
| `pnpm db:migrate`                         | applies the services' migrations                                            |

`@<scope>` is the scope of this app's package names (see `services/example/package.json`). Without
`--scope`, `stackra new` names the member after the product key in `runway.yaml`, in another scope.

## Deploy

`runway.yaml` has no deploy settings yet, so this app runs on this machine only. A later Stackra
version brings the deploy defaults; `runway.yaml` then names only what is this app's own (its
region, domain and accounts). The [Stackra docs](https://docs.stackra.figentra.com) cover each
target. Add a deploy workflow under `.github/workflows` once you have chosen one; the Quality Gate
needs no secret.

## Licence

No licence is granted yet: `package.json` says `UNLICENSED`, so the code stays yours alone. When you
choose a licence, add a `LICENSE` file and set `license` in `package.json`.
