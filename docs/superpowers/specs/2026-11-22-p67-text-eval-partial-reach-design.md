# P67 — Text-eval case for partial reach (short design)

Approved by the owner 2026-11-22. Queue item: `docs/queue/items/P67-text-eval-case-for-partial-reach.md`.

## Intent

P65 made the digest and Ask say "reached 1 of 2 backup contacts". No text-eval case covers partial reach, so a regression (the model picking "none", skipping the partial line, or the app wording drifting to full-escalation words) would go unnoticed. Since P56 the model only picks line numbers and the app writes every sentence, so the cases guard the pick and the app's wording together.

## Goals / non-goals

- Goal: partial-reach digest and Ask cases that `mention` partial reach and `notMention` "escalated" / "nothing was escalated".
- Goal: `reachCounts` computed once per event in `compact.ts`, wording unchanged.
- Non-goal: names of backup contacts in prompts (count only, decided in P65).
- Non-goal: changing any user-facing wording.

## Approaches

1. **(Picked)** Pass `escalationResult` and `escalationRecipients` through `logEvents`, validate their values, add three cases, and add an offline guard that renders the ideal pick through the real `renderDigest`/`renderAsk` and grades it with `checkLog`.
2. Encode partial reach as a new shorthand field (`reached: [1, 2]`). Rejected: a second vocabulary for what `EventSpec` already models.
3. Cases only, no guard test. Rejected: an unsatisfiable expectation would only show up as a live failure.

## Design

- `tools/texteval/src/cases.ts`: `logEvents` forwards `escalationResult` and `escalationRecipients`. `validateLogCase` rejects values outside `sent | no-devices | failed` (the `EscalationResult` values) and a non-object map.
- `tools/texteval/cases/logs.json`, three new cases:
  - digest: one critical Kitchen fire, cloud-confirmed, `escalated: true`, recipients `{b1: sent, b2: failed}` (or `no-devices`), not acknowledged.
  - ask: "Were my backup contacts told about the fire?" on the same fire.
  - mixed digest: a fully escalated smoke alarm (`{b1: sent, b2: sent}`) plus the 1-of-2 fire.
  - `mention` includes `[["1 of 2", "only some"]]`; `notMention` includes "nothing was escalated" and, where no full escalation exists, "escalated". The mixed case `mention`s both.
- Guard test (in `tools/texteval/src/data.test.ts`): for every case whose events carry `escalationRecipients`, build the log, render the all-lines pick (`renderDigest`/`renderAsk`) and expect `checkLog` content checks to pass.
- `web/src/inference/text/compact.ts`: one function returns the outcome and the counts (e.g. `escalationReach(e) → { outcome, reached, total } | null`); `escalationOutcome` and `eventStatusWords` use it, so `reachCounts` runs once per event. Existing tests stay green; exported API stays compatible.

## Verification

`npm --prefix web test`, `npm --prefix web run build`, `npm --prefix web run test:texteval`. Quota is open until Mon 2026-11-23 23:59 PT: run the new cases live with `texteval:quota` and record the result in the item Log.

## Left to the builder

Exact case ids, rooms/times, and the helper's name.

## Session lines

- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- When reaching `superpowers:finishing-a-development-branch`, run `/pick done P67` first.
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute <spec path>` in place of `superpowers:writing-plans`.
