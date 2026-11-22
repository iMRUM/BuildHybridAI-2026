# P63 — Badge for a capped or paused fire confirmation (short design)

Queue item: `docs/queue/items/P63-own-badge-label-for-a-capped-or-paused.md`.

## Intent

After P58, a hub tile for a fire confirmation that the daily cloud limit or the owner's
pause skipped reads "Cloud limit reached, alert sent on-device" (or "Cloud AI paused, …")
but carries the `cloud ?` badge, labelled "Cloud didn't answer". The cloud was never asked,
so the badge contradicts the text.

## Goals / non-goals

- Goal: a confirm skipped at the cap or pause never shows "Cloud didn't answer" on its tile.
- Goal: a real cloud failure (undecided confirm with no stop reason) still shows `cloud ?` /
  "Cloud didn't answer".
- Non-goal: the event timeline (`EventTimeline.tsx`, `PATH_BADGE`). It badges from the stored
  event, which does not record why the cloud was skipped; that is P62.
- Anti-goal: a badge that says the cloud checked something it did not.

## Approaches

- **A — reuse `on-device` ("On this laptop") — picked by the owner (2026-11-22).** The
  laptop's check matched and the alert went from there, so the badge is true; no new badge
  type; the tile text names the limit or pause.
- B — no badge, as P58 did for skipped sound/camera checks. Rejected: those checked nothing,
  while here the laptop did check.
- C — a new `cloud skipped` badge, "Not sent to cloud". Rejected: a new type that repeats the
  tile text.

## Design

- `web/src/ui/hub/verdict.ts`, `decisionBadge`: a `confirm` with outcome `undecided` and a stop
  reason (`stopOf(d) !== null`) returns `"on-device"`. Undecided with no stop reason keeps
  `"cloud ?"`. Nothing else changes.
- `where.ts` labels are unchanged (`cloud ?` stays "Cloud didn't answer").
- Tests in `web/src/ui/hub/verdict.test.ts`: limit and paused undecided confirms carry badge
  `on-device` (update the two P58 expectations); an undecided confirm with no reason still
  carries `cloud ?`. `where.test.ts` keeps its `cloud ?` → "Cloud didn't answer" row. A
  `components.test.tsx` check that a capped confirm tile shows "On this laptop" and not
  "Cloud didn't answer" is the builder's call.

## Session rules

- You are already in this item's isolated worktree. Do not create another worktree (skip
  superpowers:using-git-worktrees).
- When reaching superpowers:finishing-a-development-branch, run `/pick done P63` first, which
  closes the item and then finishes the branch.
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute <spec path>` in
  place of superpowers:writing-plans.
