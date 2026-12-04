---
# cspell:disable
name: docs-adr
description: Write or supersede an Architecture Decision Record in the house format. Use whenever a rule, boundary, technology, or process decision changes. ADRs live in the root docs/adr/ folder.
---
# ADR

This repository's ADRs live in the root `docs/adr/` folder (the first ADR creates it); this skill is the format.
Stackra's own ADRs, cited as "Stackra ADR NNNN", are on [the ADR register](https://docs.stackra.figentra.com/adr).

1. Number: one more than the highest number in `docs/adr/` on `main`. If another pull request lands the same number
   first, renumber yours before it merges.
   File: `docs/adr/NNNN-<kebab-slug>.md`.
2. Frontmatter: `title: "NNNN — Title"` and `description: "<Status> · YYYY-MM-DD"`. Status is one of Proposed, Accepted,
   Deferred, Rejected or `Superseded by NNNN`. Nothing may rely on a Proposed ADR.
3. Sections in order: `## Context`, `## Decision` (numbered rules a reviewer can say yes or no to), `## Consequences`,
   `## Enforcement` (the check by path, or `planned — <mechanism>`), `## Revival trigger` (Deferred and Rejected only),
   `## Supersedes and sources`.
4. Supersession happens in the same commit: the new ADR says `Supersedes: NNNN`; the old ADR's description becomes
   `Superseded by NNNN · <date>` and it gains a note at the top pointing forward. A partial change (one row, one decision) adds an
   "Amended by" note and keeps the description. An Accepted ADR's body is edited only for typos and its Enforcement line.
5. Projection: if the decision changes a rule, update the matching `.agents/rules/*.md` in the same commit. If
   enforceable, add the check.
6. Run `pnpm verify`.
