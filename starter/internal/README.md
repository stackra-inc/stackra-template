<!--
Stackra file contract:
Purpose: the front page of an app made by `stackra create`: its name and description, a small block saying it is built with Stackra (the unmodified mark from .github/assets/brand/, its versions and an introduction; the app's owner may delete it), what it holds, how to start it and the commands.
Boundary: orientation only; the rules are AGENTS.md and the framework is the Stackra docs.
Runtime: none (documentation)
Governing contract: Stackra ADR 0515 (the starter's internal profile)
-->

# acme-platform

A [Stackra](https://docs.stackra.figentra.com) app: a web console and one service with two modules,
with Figentra's own setup: code owners, the product deploy workflow and the agent setup in
`.agents/`. It is yours: rename, replace or delete anything here.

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
pnpm dev                     # the console and the API on this machine
```

In a fresh clone of this repository, run `pnpm install` instead of the lefthook line: it installs
the dependencies, the git hooks and `.mcp.json`.

`pnpm dev` serves the console at <http://localhost:3710> (`apps/console/runway.yaml`) and every
service behind <http://localhost:4000>, with the Encore dev dashboard at <http://localhost:9400>
(`runway.yaml`, `environments.dev.infra.gateway`). The pinned Stackra CLI has no local sign-in yet:
`services/example/README.md` says what that means for calling the `notes` routes.

## What is here

| Path                           | What it is                                                                           |
| ------------------------------ | ------------------------------------------------------------------------------------ |
| `apps/console`                 | the web console: the panel shell that renders what the services declare              |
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

`runway.yaml` says where each environment runs. Set your own accounts there, then deploy with
`pnpm exec stackra deploy` (its `--help` lists the options); the
[Stackra docs](https://docs.stackra.figentra.com) cover each target. `.github/workflows/deploy.yml`
does not deploy this app yet. It runs on each push to `main` (dev and staging) and on a manual run
approved in the `production` GitHub environment, but its two commands are the product build and the
product deploy (`--product`). Those publish only the web surfaces and mobile apps in the `surfaces:`
and `mobile:` blocks of `runway.yaml`, and this app has neither, so neither the console nor the
service ships. What is missing is a step that runs the deploy without `--product`
(`--env <environment>`): it ships every target `runway.yaml` names for that environment (the service
and the console). The workflow's header names the secrets it reads.

## Licence

No licence is granted yet: `package.json` says `UNLICENSED`, so the code stays yours alone. When you
choose a licence, add a `LICENSE` file and set `license` in `package.json`.
