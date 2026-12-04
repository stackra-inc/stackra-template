<!--
Stackra file contract:
Purpose: what lives under services/ in this repository.
Boundary: placement and naming only; the grammar is the Stackra docs' programming model, and
          placement in the topology is the root runway.yaml.
Runtime: none (documentation)
Governing contract: Stackra ADR 0111 and 0259 (services host modules), ADR 0260 (generated
                    clients), ADR 0296 (runway v3), ADR 0349 (decision 2: product package names)
-->

# services

One folder per deployable service (`@<scope>/service-<name>`, `tier:service`). A service hosts
modules and owns no behaviour itself (ADR 0111, 0259). Services never import each other: they inject
each other's generated clients and listen to each other's public events (ADR 0260), both generated
from the producer's committed `stackra.manifest.json`.

| Service   | What it is                                                                                |
| --------- | ----------------------------------------------------------------------------------------- |
| `example` | the example service: the tenant-owned `notes` resource, the golden path; rename or delete |

Create a service with `pnpm new service <name> --scope @<scope> --area <public|app|admin|platform>`.
`--scope` keeps it in the repository's own npm scope; without it, `stackra new` names it after the
product key in the root `runway.yaml` (ADR 0349 decision 2). It writes package.json,
`stackra.config.ts` (`defineService({ area })`), `runway.yaml` (what it needs, per environment),
tsconfig.json, turbo.jsonc, `assets/`, README.md, AGENTS.md and CHANGELOG.md, and nothing under
`src/`: feature modules go in `src/modules/<key>/<group>/<name>.<kind>.ts`. Nobody writes `main.ts`
or a root module that only lists what gen can derive: gen writes `.stackra/entry/server.ts`. Where
the root runway has a production topology (`environments.production.topology.groups`), every service
is placed in one of its groups before `stackra validate` passes; the example sits in the `example`
group. A service with tenant-owned tables depends on `@stackra/tenancy` and ships its isolation
tests in `test:int`, as the example does. Its forced row policy isolates the rows; gen does not yet
bind the pipeline's call isolation and tenancy check in a server, so until it does a deployed call
fails closed (no row shown or written), as the example's README explains.
