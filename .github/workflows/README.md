<!--
Stackra file contract:
Purpose: the index of the repository's GitHub workflows and the scripts they run (the pre-release
         gate, the test-tier check, the registry probe, the catalog bump and the example drift
         check).
Boundary: documentation only; the workflow files are the source of truth.
Runtime: none (documentation)
Governing contract: Stackra ADR 0019 (least privilege, pinned actions), ADR 0027 (toolchain from
                    mise.toml), ADR 0182 (test tiers), stackra-15 (the example drift check), ADR 0013
                    and STA-2884 (the catalog follows the registry's latest; the probe fails closed)
-->

# `.github/workflows/`

| Workflow                   | Runs on                                                                        | Does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| -------------------------- | ------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ci.yml`                   | pull requests to `main`, merge-queue groups (`merge_group`), pushes to `main`  | **Quality Gate**. The registry probe (`node .github/scripts/registry-probe.mjs`) fails closed: when the catalog's `@stackra/cli` is on the registry the job runs the install-free pre-release gate (`node .github/scripts/preview-gate.mjs`: pull request title and commit messages, format, spelling, config files, secrets scan, the test-tier wiring, the scripts' tests), then installs and runs lint, the root scripts' lint (`pnpm lint:root`: `.github/scripts`, `.agents` and `.opencode`, which no member holds), typecheck, build, gen and gen check, `pnpm validate`, Squawk (a framework migration, one whose gen header names an `@stackra/` source, skips `ban-drop-not-null` and `ban-drop-constraint`; the app's own keep every rule), the unit tests (`turbo run test`) and the integration tests on Postgres (`turbo run test:int`, Testcontainers on the runner's Docker); a registry or network error fails the job; an unpublished pin fails it too unless the probe step sets `STACKRA_PRE_RELEASE: "true"`, which runs the pre-release gate alone. OSV-Scanner runs as its own job. The repository variable `CI_TESTS=off` skips the two test steps. A superseded pull request run is cancelled |
| `starter-create-smoke.yml` | pull requests to `main`, pushes to `main`, manual (a core ref)                 | **Starter create smoke test** (this repository only): builds Stackra core (`main`, or the ref given) and runs its `tools/scripts/create-smoke.mjs` with this checkout as the starter: `stackra create`, `stackra dev`, `/healthz` and `/readyz`, a dev sign-in, 401 for a missing and a forged token, and an authenticated list, create, idempotent replay and read-back of a note. When core at that ref has no `create-smoke.mjs` (it is not on core's `main` until STA-2829 merges), the job warns, says so in the step summary and skips the build and the test. Advisory. `stackra create` never writes a `starter-*.yml` workflow into an app (STA-2829)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `release.yml`              | pushes to `main`; `workflow_dispatch` with a `dry_run` input (publish dry run) | Changesets: opens or updates the "version packages" PR, publishes released packages to npm with provenance (trusted publishing, no token), then builds a CycloneDX SBOM when something was published. Skipped (green) until `pnpm-lock.yaml` is committed                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `catalog-latest.yml`       | daily (04:23 UTC); `workflow_dispatch` with a `dry_run` input                  | Moves catalog `stackra` (the `@stackra/cli` pin with it) to each package's `latest` dist-tag (`node .github/scripts/stackra-catalog.mjs`), refreshes `pnpm-lock.yaml` and opens one pull request as the stackra-bot App (`STACKRA_BOT_APP_ID`, `STACKRA_BOT_PRIVATE_KEY`), so the Quality Gate runs on it; closes the older catalog-latest pull requests it supersedes. A registry error, a deprecated `latest` or a `latest` line that does not install fails the run. Never pushes to `main`, never force-pushes, never merges                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |

## Rules

- Least privilege (Stackra ADR 0019): `permissions` at the workflow is read-only or empty, and a job
  asks only for what it needs.
- No long-lived token is a repository secret where OIDC works (npm trusted publishing; your secret
  store's OIDC login).
- Third-party actions are pinned to a commit SHA, with the version in a comment; Renovate
  (`renovate.json5`) proposes the updates.
- Runner images are pinned (`ubuntu-24.04`), so an image upgrade is a reviewed change.
- The toolchain comes from `mise.toml`, so CI runs the same versions as a contributor.
- Secrets (Stackra ADR 0525, amendment 2026-12-05): no repository secret and no stored credential. A
  job that needs a value runs core's pinned `secrets-decrypt` action, which logs in to the
  self-hosted vault (`https://vault.figentra.com`) as the job itself over GitHub OIDC
  (`id-token: write`), reads the one folder its scope maps to and exports the values, masked. Each
  call passes `identity-id: ${{ vars.INFISICAL_IDENTITY_ID }}` (the GitHub environment's variable,
  or the repository's), plus `pr-identity-id` (`vars.INFISICAL_PR_IDENTITY_ID`) in workflows that
  run on pull requests and `branch-identity-id` (`vars.INFISICAL_BRANCH_IDENTITY_ID`) in those that
  run on another branch (a dispatch, the merge queue). Each identity is bound to one OIDC subject
  and reads only its projects (core's `.github/actions/secrets-decrypt/identities.json`).
- Turborepo remote cache (Stackra STA-1393): release.yml reads `ci/build/turbo` (`TURBO_API`,
  `TURBO_TOKEN`, `TURBO_TEAM`, `TURBO_REMOTE_CACHE_SIGNATURE_KEY`). Without the read the step fails
  softly and turbo uses its local cache only. `TURBO_API` is `https://turbo.figentra.com`, the
  shared address for every Figentra product (STA-3828); the cache team stays `stackra`, and
  `turbo.stackra.figentra.com` stays an alias of the same Worker, so an older `TURBO_API` keeps
  working.
- Registry read token (optional): pnpm 12 ignores the token line in the repository `.npmrc`, so
  every job that installs runs `.github/actions/registry-auth` first, with the identities above. It
  always writes the scope-to-registry lines to `~/.npmrc`. When the vault has
  `STACKRA_REGISTRY_TOKEN` in `ci/build/registry` (vault project `ci-build`, which every figentra
  repository's identities may read), it also masks the token and writes the auth line. Public
  `@stackra/*` reads need no token, so without one the step continues with a notice (a vault read
  that finds nothing leaves one error annotation from the read step, which does not fail the job).
  It fails only when a `@stackra-pro/*` package is in the dependency tree (a `package.json` or the
  lockfile names one) and no token exists; reads of `@figentra/*` are refused without one.

## Tests in the gate

The gate runs both test tiers of Stackra ADR 0182 on a pull request for the members it affects, and
on every member on `main` and in the merge queue:

- `turbo run test`: each member's unit suite (`stackra test`).
- `turbo run test:int`: each member's `.int.test.ts` files and the tenant-isolation test
  `stackra gen` writes into a service's `.stackra/tests` when it has tenant-owned models (Stackra
  ADR 0239). The tests start their Postgres with Testcontainers on the runner's Docker; nothing is
  cached (turbo `test:int` has `cache: false`). turbo runs the task only in members that define it,
  so the pre-release gate's `tiers` check (`.github/scripts/test-tiers.mjs`) fails when a member
  with integration tests has no `test:int` script, and when either step is removed.

Set the repository variable `CI_TESTS` to `off` (**Settings → Secrets and variables → Actions →
Variables**) only where the tests run somewhere else; the gate then prints a notice instead.

## Branch rules

`.github/rulesets/main.json` is the ruleset for `main`: pull requests only, squash merges, linear
history, one approving review from a code owner after the last push, every review thread resolved,
and the `Quality Gate` check from GitHub Actions passing on an up-to-date branch. Import it under
**Settings → Rules → Rulesets → Import a ruleset**. The merge queue is off; `ci.yml` already answers
`merge_group`, so turning it on later is one `merge_queue` rule in that file.

## Run the gate locally

`node .github/scripts/preview-gate.mjs` runs the same checks as the pre-release Quality Gate (the
pull request title when `PR_TITLE` is set, commit messages against `origin/main`, format, spelling,
config files parse, secrets scan, the test-tier wiring, the `node:test` suites under
`.github/scripts/__tests__`); name checks to run a subset, for example
`node .github/scripts/preview-gate.mjs format spelling`. It needs only Node and the gitleaks pinned
in `mise.toml`.

`node .github/scripts/example-drift.mjs` (the second half of `pnpm validate`) fails when
`services/example` differs from what `stackra new` writes for it today (the example package carries
the OS shells' entries, so it is not checked); it needs the workspace install (the `stackra` CLI)
and skips an example the product deleted.

Runbooks: [CI](https://docs.stackra.figentra.com/runbooks/ci) and
[release](https://docs.stackra.figentra.com/runbooks/release).
