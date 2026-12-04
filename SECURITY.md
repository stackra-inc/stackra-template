<!--
Stackra file contract:
Purpose: the security policy: how to report a vulnerability, what to expect, what is supported and how to ignore a dependency advisory whose fix must wait.
Boundary: policy only; the repository setting that turns private reporting on is a maintainer step.
Runtime: none (documentation)
Governing contract: Stackra ADR 0019 (supply-chain hardening), ADR 0007 (documentation standard)
-->

# Security policy

## Reporting a vulnerability

Do not open a public issue, pull request or discussion. Report privately through GitHub's private
vulnerability reporting: the **Report a vulnerability** button on the repository's **Security** tab
(the issue form's "Security report" link opens the same page). Only the maintainers can read the
report.

Include the affected member (for example `services/example`), the version or commit, the steps to
reproduce, and the impact you see. Never put a secret value in a report; name the secret instead.

## What to expect

- Acknowledgement within three business days.
- An assessment and a fix or mitigation plan once the report is confirmed.
- A GitHub security advisory when the fix ships, with credit to you if you want it.

## Supported versions

| Component                                | Supported                                                                     |
| ---------------------------------------- | ----------------------------------------------------------------------------- |
| Apps and services (`apps/`, `services/`) | the revision deployed from `main`; a fix ships as a new deploy                |
| Published packages (`packages/`)         | the latest minor release of the current major; older releases are not patched |

## Scope

The apps, services and packages in this repository, its CI workflows and its configuration. Issues
in a third-party dependency go to that project; tell us too if this repository is affected.

CI scans the dependencies with OSV-Scanner. To ignore an advisory whose fix must wait, add an
`[[IgnoredVulns]]` entry (`id`, `ignoreUntil` as a date, `reason`) to `osv-scanner.toml` next to
`pnpm-lock.yaml`, creating the file if it is not there.

## For maintainers

Private vulnerability reporting is a repository setting: turn it on under **Settings → Code security
→ Private vulnerability reporting** before the first release.
