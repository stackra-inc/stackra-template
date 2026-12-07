<!--
Stackra file contract:
Purpose: the agent entry of this app: what it holds and how to work in it. The framework's rules are in the
         Stackra docs, and the Stackra MCP server answers what exists here.
Boundary: this app's facts only. The programming model is the Stackra docs' to state, and each member's own
          AGENTS.md holds that member's rules.
Runtime: none (documentation)
Governing contract: Stackra ADR 0294 (as amended by programming model v3.1)
-->

# acme-platform

A [Stackra](https://docs.stackra.figentra.com) app: one service with two modules, and a web console
that is a surface, not a member (`surfaces.console` in `runway.yaml`, with
`shell: stackra/console@0`: it shows the resources the services declare). It is yours: rename,
replace or delete anything here.

## Where things are

| Path                       | What it is                                                               |
| -------------------------- | ------------------------------------------------------------------------ |
| `services/example`         | the example service; its `notes` module is the pattern to copy           |
| `runway.yaml`              | the app's name, product key, dev ports and how it ships, with defaults   |
| `pnpm-workspace.yaml`      | the members and the catalogs: every version is pinned there              |
| `mise.toml`                | the toolchain: node, pnpm and the tools the hooks and the gate run       |
| `.mcp.yaml`                | the MCP server for coding agents; `pnpm install` renders `.mcp.json`     |
| `.github/workflows/ci.yml` | the Quality Gate, on every pull request and every push to `main`         |
| `.stackra/`                | what `stackra gen` writes in each member; gitignored, never edited       |
| `stackra.manifest.json`    | a member's contract, written by gen and committed, with its OpenAPI file |

## How the framework works

The path says the kind, the base class is the kind, the type gives the shape, and the names give
identity. You write one class per file in the folder of its kind (an action in `actions/`, a model
in `models/`, a migration in `database/migrations/`), and `stackra gen` derives the rest: the
wiring, the HTTP and MCP endpoints, the typed clients and the tool configs.

- Copy the pattern from `services/example`: its README names what each file shows, and its own
  `AGENTS.md` lists the rules that fail the build.
- Ask the Stackra MCP server in `.mcp.yaml` what exists here (kinds, routes, the manifest) instead
  of guessing.
- Read the rule for a kind in the [Stackra docs](https://docs.stackra.figentra.com) before writing a
  kind this app does not have yet.

## Commands

| Command                                   | What it does                                                                |
| ----------------------------------------- | --------------------------------------------------------------------------- |
| `pnpm dev`                                | runs the API on this machine                                                |
| `pnpm new <kind> <name> --scope @<scope>` | adds a member named `@<scope>/<name>` (a service `@<scope>/service-<name>`) |
| `pnpm gen`                                | regenerates `.stackra/`, the manifests and the clients after a change       |
| `pnpm verify`                             | format, lint, typecheck, test, build, gen check and validate: the gate      |
| `pnpm test` / `pnpm test:int`             | the unit tests / the integration tests on Postgres (Docker)                 |
| `pnpm db:diff`                            | writes the next migration from the models                                   |
| `pnpm run doctor`                         | checks this machine (`run`, because `pnpm doctor` is pnpm's own)            |

`@<scope>` is the scope of this app's package names (see `services/example/package.json`). Without
`--scope`, `stackra new` names the member after the product key in `runway.yaml`, in another scope.

An agent starts the app with `pnpm dev` and calls the API at <http://localhost:4000> (`runway.yaml`,
`environments.dev.infra.gateway.port`). `.claude/launch.json` lists only the console surface
(`surface-console`): `stackra gen` writes it from the runways and, at the pinned CLI, leaves
services out of it; `pnpm exec stackra dev --surface console` serves the console on the services. A
call to a protected route sends `authorization: Bearer $(pnpm exec stackra dev token)`: the seeded
dev user's token, which only `pnpm dev` accepts and no deployed service does; the user holds owner
there (`services/example/README.md` shows a call).

## Rules

- Run `pnpm gen` after any change to a declaration, and commit the member's `stackra.manifest.json`
  and `openapi.json` with it. Never edit a file under `.stackra/`.
- A version is written once, in a `pnpm-workspace.yaml` catalog; a member says `catalog:<name>` or
  `workspace:*`. The one exception is a service's `encore.dev`: `stackra validate` holds it to the
  literal version in the root `package.json` (`stackra.engine`), which the service runtime needs to
  build. Keep the dependency's name and the root key as written: the pinned CLI reads both.
- A test sits in `__tests__/` beside its subject. A tenant-owned table ships its isolation test in
  the integration tier.
- Secrets are named, never written: no value in a file, a commit, a log or a message.
- Branch from `main`, one change per branch. An agent prepares the branch and the pull request
  description and hands the owner the commands; `git push` and `gh` are denied to agents. The owner
  pushes, opens and merges from their own login, and the Quality Gate must pass before it merges.
- Commits are Conventional Commits (`.commitlintrc.yaml`). Never `--no-verify`, never `LEFTHOOK=0`.
- Before editing a member, read its README and its `AGENTS.md`, then its tests.
