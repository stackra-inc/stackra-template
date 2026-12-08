---
name: qa-sweep
description: Run an independent QA sweep before a release or after a large change - hunters look for faults across flows, pages, the API and edge cases, adversarial verifiers try to disprove each finding, and only what no verifier could disprove is filed, deduplicated against open issues, with its evidence. Neither the hunters nor the verifiers may have written the change. Use before tagging a release, after a launch-sized merge, or when asked for "a QA pass", "a bug hunt" or "independent testing".
---

# QA sweep

The agent that wrote a change is the worst judge of it: it tests what it meant to build. A sweep puts fresh agents on
the running app, with no memory of how it was built, and keeps only the findings a second fresh agent tried and failed
to knock down. Launch sweeps run this way found faults the authors had missed; this skill is that workflow,
packaged.

Run it with one command: `/qa-sweep <scope>` (Claude Code) or the `qa-sweep` skill in another assistant. `<scope>` is a
git range (`v1.4.0..HEAD`), a pull request number, or `release` for everything since the last tag.

## 1. Refuse the authors

1. List who wrote the scope: `git log --format='%an <%ae>%n%(trailers:key=Co-Authored-By)' <range>`, plus
   the session and agent names in the pull requests' bodies and their Linear issues.
2. If this session wrote, reviewed or merged any commit in the range, stop and say so: another session runs the sweep.
3. Hunters and verifiers are always new subagents, `qa-hunter` and `qa-verifier`, started with only the brief below,
   never a builder persona (`service-builder`, `frontend-builder`, `mobile-builder`, `package-builder`) and never a
   subagent that worked on the scope. Give each one the author list and tell it to stop if it recognises its own work.

## 2. Split the hunt

Cut the scope into areas, one hunter each. Cover at least:

- **Flows**: sign-in, sign-up, the main jobs of each role, payments and anything that sends mail or messages.
- **Pages**: every route the scope touched, in English and Arabic (right-to-left), light and dark, phone and desktop.
- **API**: every endpoint the scope touched, with a bad token, another tenant's ids, missing and oversized fields.
- **Edge cases**: empty, loading and error states, slow network, double submit, back button, expired session.

## 3. Hunt, within the lane limit

- Run at most `QA_SWEEP_CONCURRENCY` subagents at once (default **3**). Never more than the lane limit your session
  was given: a sweep that floods the build box or the rate limits stops every other lane.
- Each hunter works read-only against a preview or staging host (never production data, never a real person's
  account) and returns findings in this shape, one JSON object per line:

```json
{
  "id": "H3-2",
  "area": "pages",
  "title": "Arabic invoice page cuts the total",
  "steps": ["…"],
  "expected": "…",
  "actual": "…",
  "evidence": ["screenshot path", "console line", "request and status"],
  "signature": "pages:/invoices/:id:ar:overflow"
}
```

`signature` is the area, the route or endpoint with ids replaced by `:id`, and a short symptom: the same fault seen
twice has the same signature.

## 4. Try to disprove every finding

- Hand each finding to a **different** `qa-verifier`, never to the hunter that found it, with only the finding.
- The verifier's job is to knock it down: reproduce it from the steps on a clean session, check whether it is
  intended behaviour (the docs, the ADRs, the issue that asked for it), and whether it is the test setup's fault.
- It answers `CONFIRMED` with its own reproduction, or `DISPROVED` with the reason. No reproduction means `DISPROVED`.

## 5. File what survived, once

1. Drop findings with the same signature to one, keeping the clearest evidence.
2. For each confirmed finding, search the open issues for its signature and title (`pnpm linear open`, or
   `gh issue list --search "<signature>" --state open`). A match gets a comment with the new evidence; no new issue.
3. Otherwise file one issue per finding (`pnpm linear create --title "…" --labels qa`), with the steps, the evidence,
   the signature and both agents' names. Never file a disproved finding.

## 6. Report

Post the report on the release or pull request, and keep it in the issue that asked for the sweep:

| Section   | What it holds                                                                 |
| --------- | ----------------------------------------------------------------------------- |
| Scope     | the range, the hosts and the authors who were kept out                        |
| Confirmed | each filed or commented issue, its signature and severity                     |
| Disproved | each finding knocked down, with the verifier's reason                         |
| Coverage  | the areas hunted, the languages and devices covered, and what was not covered |

Read it top down: confirmed findings block the release until each is fixed or the owner accepts it in writing;
disproved ones are there so the next sweep does not chase them again; the coverage line says what this sweep cannot
vouch for.
