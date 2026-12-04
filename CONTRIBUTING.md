<!--
Stackra file contract:
Purpose: how to contribute here: set-up, branches, the checks a change passes, commit messages,
         the change risk a pull request states, formatting and spelling, and conduct.
Boundary: a short guide. The working rules are in AGENTS.md and the `.agents/` rules; the decisions
          they cite are the Stackra ADRs.
Runtime: none (documentation)
Governing contract: Stackra ADR 0007 (documentation standard), ADR 0120 (change risk)
-->

# Contributing

The working rules live in [`AGENTS.md`](AGENTS.md), with the rules and skills in `.agents/`; the
project's guides are in [`docs/`](docs/template-guide.md) and the framework's in the
[Stackra docs](https://docs.stackra.figentra.com). The short version:

1. `mise install`, then `pnpm install` (dependencies, git hooks and the MCP config).
2. Branch from `main`; one change per branch, linked to its issue.
3. Versions come only from `pnpm-workspace.yaml` catalogs or `workspace:*`. A file's group folder
   and kind suffix say what it is, its class extends that kind's base, and it exports exactly one
   declaration: an action's Input and Output go to `schemas/`, a component's Props to
   `<name>.props.ts` (`AGENTS.md`, programming model v3.1). Tests sit in `__tests__/` beside their
   subject. Run `pnpm gen` after changing a declaration; commit the member's `stackra.manifest.json`
   and `openapi.json` (at the member root) with the change. A changed identity fails
   `stackra gen --check` unless the class or field carries `@Renamed(old)`. `.stackra/` is never
   committed.
4. When a published package changes, add a changeset in the same change: `pnpm changeset`, pick the
   packages and the bump (`patch`, `minor`, `major`), and write the release note
   ([`.changeset/README.md`](.changeset/README.md)). Apps and services need none; they deploy by
   commit.
5. Use conventional commits (`.commitlintrc.yaml`, rules from `@stackra/commitlint-config`).
6. The Quality Gate (`.github/workflows/ci.yml`) runs lint (the members, then the root scripts in
   `.github/scripts`, `.agents` and `.opencode` through `pnpm lint:root`), typecheck, build, gen
   check, validate, the unit tests (`pnpm test`) and the integration tests on a real Postgres
   (`pnpm test:int`, Testcontainers, needs Docker); `pnpm verify` runs the same checks, apart from
   `pnpm lint:root`, with format, boundaries and knip. A member with `.int.test.ts` files, or with
   tables gen writes a tenant-isolation test for, declares `"test:int": "stackra test --tier int"`
   (the gate's `tiers` check refuses one that does not). Where the repository variable `CI_TESTS` is
   `off`, the tests run on the box after the merge instead ("Tests run later" below); `pnpm spell`
   clean.
7. Open a pull request using the template and state its change risk (below). A reviewer other than
   the author approves; the code owners in `.github/CODEOWNERS` review the files they own.

## Change risk

Every pull request states one level, the highest that applies
([Stackra ADR 0120](https://docs.stackra.figentra.com/adr/0120-sdlc-spec-location-lanes-and-change-risk)):

| Level | The change touches                                                                                                                                       |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R0    | docs, comments or tests only                                                                                                                             |
| R1    | one member, internally, with no contract change                                                                                                          |
| R2    | a public contract, a new package or member, several members, a new dependency or a UI surface                                                            |
| R3    | auth, IAM, tenancy or row-level security, tenant-data migrations, money, personal data, secrets, webhooks or outbound HTTP, cryptography, CI permissions |

An R3 change needs a review from a code owner of the area it touches.

## Formatting and spelling

oxfmt (`.oxfmtrc.jsonc`) is the only formatter, the same in the editor, the pre-commit hook and CI.
It owns `ts` `tsx` `mts` `cts` `js` `jsx` `mjs` `cjs`, `json` `jsonc` `json5`, `yaml` `yml`, `toml`,
`md` `mdx`, `css` and `html`. Markdown prose wraps at 100 columns.

- oxfmt formats whole files only: VS Code "Format Selection" is not supported, so save formats the
  whole file (`.vscode/settings.json`). Even Better TOML stays for TOML schemas and validation, not
  formatting.
- `pnpm format` writes, `pnpm format:check` checks; lefthook checks staged files and CI checks the
  whole repository. `.oxfmtrc.jsonc` ignores generated and vendored paths, and the agent setup in
  `.agents/`.
- A file type gets a second formatter only when oxfmt cannot format it (shell scripts would take
  shfmt), and is added to this section.
- Spelling is British English with US English accepted (`cspell.config.yaml`, Stackra ADR 0300):
  `pnpm spell` checks the repository, lefthook checks staged files and CI checks everything. Add a
  real project word to the `words` list there, never to your own editor settings.

## Conduct

This project follows the
[Contributor Covenant, version 2.1](https://www.contributor-covenant.org/version/2/1/code_of_conduct/).
Report unacceptable behaviour privately to a member of the maintainers team; reports are handled
confidentially.

The maintainers team (`.github/CODEOWNERS`): `@acme/platform-team`.

Report security issues privately, as described in [`SECURITY.md`](SECURITY.md).

## Tests run later: merge now, label `needs-testing`

This section applies where the repository variable `CI_TESTS` is `off`: Figentra's own copy of this
template, whose tests run on the testbed (STA-2064). A product created from the template leaves the
variable unset, and its Quality Gate runs the unit and integration tests on every pull request.

Owner decision 2026-11-03 (STA-2083, replaces "Tests run on the box"): nothing waits on tests before
it lands. No box run before the merge and no waiting on CI: open the pull request and merge it right
away (`gh pr merge --squash --admin`), then add the Linear label `needs-testing` to its STA issue
and a `Needs testing: <what to run>` line to the pull request body. The tester lane later runs those
tests on the box (`ci-box run "template STA-n" . "pnpm verify"`; `stackra testbed run` once the
testbed is live) and removes the label. With `CI_TESTS=off` GitHub CI runs no tests; its other
checks still run after the merge and stay visible. Nothing installs or tests on a workstation.
