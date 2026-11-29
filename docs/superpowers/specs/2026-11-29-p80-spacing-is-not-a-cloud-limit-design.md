# P80 — Details panel does not call spacing a cloud limit (short design)

Approved by the owner 2026-11-29 (with "use Impeccable if applicable": its `clarify` pass set the wording below).

## Why

The hub's "How it decided" details lump vision frames held back by the 10 s per-camera spacing
(`VISION_INTERVAL_MS`) together with frames refused by the daily cloud cap, under
"Not sent: over the cloud limit". Judges read that as "the daily cap was hit". Judge-facing; before P19/P38.

## How it works today

`router.ts` records both as a `cloud`/`vision` decision with outcome `capped`. Only a cap or pause stop
adds `reason` (`STOP_REASON.limit` "daily cloud cap" / `STOP_REASON.paused` "cloud paused"); spacing has no
reason. `RouterStats` counts both into `cloud.capped`. In the decisions table, `decisionWords` turns a
reason-less `capped` row into Where "Cloud", Result "Over the cloud limit". Tiles already ignore spacing rows.

## Approaches

- **A (picked): split by the existing `reason`.** Stats count `capped` with a stop reason as `capped`,
  without one as `spaced`. No router or outcome-type change. Smallest change, same truth.
- B: a new `spaced` outcome from the router. Touches every outcome union, the fake router and tests for no extra gain.
- C: rename the label only. Still mixes two different counts; fails *Done when*.

## Design

- `web/src/inference/router/stats.ts`: `cloud.spaced` counts vision `capped` decisions with no `reason`;
  `cloud.capped` keeps only those with a stop reason. `cloud.vision` is left as is.
- `web/src/ui/hub/routerPort.ts` / `routerAdapter.tsx` / fake router: carry `spaced` through (default 0).
- `web/src/ui/hub/HybridPanel.tsx` details rows (Impeccable clarify wording):
  - "Frames held back: one per camera every 10 s" → `cloud.spaced`
  - "Frames not sent: daily cloud limit reached or cloud paused" → `cloud.capped`
- `web/src/ui/hub/verdict.ts` `decisionWords`: a `capped` row with no stop → Where "Not sent",
  Result "Held back (one frame per 10 s)". Rows with a stop keep today's words.
- Debug screen (`RouterDebugScreen.tsx`) may show the spaced count too (builder's call).
- Tests: stats counts both; panel shows both labels with their counts; decisions row words for both.

## Done when (from the item)

Separate counts and labels; a test covers both labels; the hosted demo after a few minutes shows no
"over the cloud limit" while under the cap. The hosted check runs after the branch lands on master and
Hosting is deployed from master (deploy only from master).

## Session notes

- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- When reaching `superpowers:finishing-a-development-branch`, run `/pick done P80` first.
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute <spec path>` in place of `superpowers:writing-plans`.
