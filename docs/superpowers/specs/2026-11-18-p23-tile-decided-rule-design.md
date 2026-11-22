# P23 — Tile shows the rule the router decided (short design)

Queue item: `docs/queue/items/P23-tile-shows-the-fire-verdict-the-router-d.md`. Approved by the owner 2026-11-18.

## Session notes (keep through the plan)

- You are already in this item's isolated worktree (`.worktrees/P23`). Do not create another worktree (skip `superpowers:using-git-worktrees`).
- When reaching `superpowers:finishing-a-development-branch`, run `/pick done P23` first.
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute <spec path>` in place of `superpowers:writing-plans`.

## Intent

The hub tile and the event timeline must name the same rule. Today a device frame-check `match` decision carries the rule ids of *every* question in the combined prompt (`questions.flatMap(q => q.ruleIds)` in `router.ts`), and `fromDecision` (`ui/hub/verdict.ts`) names `ruleIds[0]`, which is always the first fire rule (`unattended-fire`). So:

- during the P05 start floor, a fire match shows "Unattended fire" while the router writes "Fire or smoke (people present)";
- a fall or custom-rule match on a camera that also watches fire shows "Unattended fire";
- a fall match that is not still long enough yet (no event) still shows an alarm.

## Goals / non-goals

- Goal: the tile names the rule the router decided: the one it wrote an event for, or would have but the cooldown held back.
- Goal: a match that produced no decided rule (stillness timer running, fire rule disabled) shows a neutral "Watching…" state, never an alarm.
- Non-goal: changing how rules resolve, Firestore events, or the timeline.
- Anti-goal: the tile showing a stronger alarm than what the router decided.

## Approaches

1. **Router records the decided rules on the decision (picked).** Run `VisualDecider.decide` before recording the frame-check decision and add `decidedRuleIds` (candidates plus cooldown-skipped rule ids, in order). The tile names `decidedRuleIds[0]`. Correct for every rule, no Firestore needed, tile agrees with the router's own log.
2. Tile prefers the newest event for the source. No router change, but it only fixes fire, still mislabels fall and custom matches, lags the Firestore write, and is silent on cooldown. Rejected.

## Design

- `Decision` (`inference/router/stats.ts`) and `HubDecision` (`ui/hub/routerPort.ts`) gain optional `decidedRuleIds?: string[]`. `ruleIds` keeps its meaning (the rules the check asked about).
- `router.ts` frame-check path: on a parsed reply, call `decider.decide(...)` first, then record the frame-check decision with `decidedRuleIds` = `out.candidates.map(c => c.rule.id)` followed by cooldown-skipped ids (deduplicated). Order of the other side effects (presence save, boost, skip records, writes) is unchanged. `no-rule` skips are not decided rules. Applies to both device and cloud-vision checks.
- `verdict.ts` `fromDecision`, for `match`:
  - `decidedRuleIds` present and non-empty → name that rule, tone from its severity.
  - `decidedRuleIds` present and empty → `{ text: "Watching…", tone: "muted" }` with the on-device badge.
  - absent (old fakes / other routers) → today's behaviour (`ruleIds[0]`).
  - `confirmed` decisions already carry the single resolved rule; unchanged.
- Cooldown case: the decided rule is the one the router resolved. The decision also carries `heldRuleIds` (the decided rules the cooldown held back). A match whose decided rules are all held writes no event, so the tile skips it and keeps its earlier verdict (for example the cloud's dismissal); only if nothing older is in the log does it name the held rule. (Added after the final review.)
- The "Watching…" badge comes from the decision kind as for every other verdict: `on-device` for frame checks, `cloud vision` for vision checks.

## Tests (Done when)

- Router unit test: a fire match during the start floor (no presence history) records `decidedRuleIds: ["fire-attended"]`; after the window with nobody seen, `["unattended-fire"]`; a fall match not yet still records `[]`; a cooldown-held fire match records the resolved id.
- Verdict unit test: start-floor fire decision shows "⚠ Fire or smoke (people present)", not "Unattended fire"; empty `decidedRuleIds` shows "Watching…"; absent field keeps the old behaviour.
- Live on the emulators with `fire-unattended.mp4`: tile and newest timeline event name the same rule during the first 2 minutes, and both say "Unattended fire" after.
- `npm --prefix web test` and `npm --prefix web run build` pass.

## Left to the builder

Exact test fixture wiring, and the "Watching…" copy if a better word fits the tile's existing tone.
