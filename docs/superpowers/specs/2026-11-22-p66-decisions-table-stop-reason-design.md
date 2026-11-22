# P66 — Decisions table says why the cloud was skipped (short design)

Queue item: `docs/queue/items/P66-decisions-table-says-why-the-cloud-was.md`. Approved by the owner 2026-11-22.

## Why

After P63 a fire confirm skipped at the daily cloud limit or while the cloud is paused reads "On this laptop · Cloud limit reached, alert sent on-device" on its tile, but the hub's "Last 10 decisions" table lists the same check as `cloud · confirm · undecided`, which looks like a cloud failure. Capped vision (`capped`) and skipped audio (`skipped`) rows have the same gap.

## Goals

- A decision row whose `reason` is a cloud stop (`STOP_REASON.limit` / `STOP_REASON.paused`) shows P58's wording in the outcome cell: "Cloud limit reached" / "Cloud AI paused" (`STOP_LEAD`), in place of `undecided` / `capped` / `skipped`.
- Where cell: a stopped confirm reads `on-device` (the laptop's check decided, matching the tile); a stopped vision or audio check reads `not sent` (nothing was checked anywhere). Every other row is unchanged.
- A genuine cloud failure (`undecided` with any other reason, or none) keeps `cloud` / `undecided`.
- The tile badge tooltip is a readable sentence per badge, not the raw `TileBadge` code.
- `verdict.test.ts` gains "a newer verdict wins over an older capped confirm".

## Non-goals

- No router or decision-log changes: the reason strings stay as they are.
- No change to the tile text, badge labels, the timeline, or the banner.

## Approaches

1. **(Picked)** A small exported helper in `verdict.ts` (`decisionRow(d)` returning `{ where, whereLabel, outcome }`, built on the existing `stopOf` and `STOP_LEAD`) that `HybridStrip` uses for the table. One source of truth for the stop wording.
2. Inline the reason check in `HybridStrip`: duplicates `stopOf` and drifts.
3. Have the router write a display string into the decision: mixes UI wording into the log, and older routers would not send it.

## Design

- `verdict.ts`: export `decisionRow(d: HubDecision)`. A stopped confirm (`undecided` + stop reason) gives `{ where: "device", whereLabel: "on-device", outcome: STOP_LEAD[stop] }`; a stopped vision/audio (`capped`/`skipped` + stop reason) gives `{ where: "none", whereLabel: "not sent", outcome: STOP_LEAD[stop] }`; otherwise the current where label and `d.outcome`.
- `HybridStrip.tsx`: the table row uses `decisionRow`; the where cell's class is `where-${where}`.
- `where.ts`: add a `TITLE: Record<TileBadge, string>` of plain sentences and return it from `whereBadge` as `title`; `SourceTile` uses `badge.title`.
- Tests: `verdict.test.ts` (decisionRow: capped confirm, paused confirm, capped vision, skipped audio, genuine undecided, plain match; newer verdict beats an older capped confirm), `where.test.ts` (every badge has a sentence title, never the raw code), `components.test.tsx` (the table row shows "Cloud limit reached"; the tile badge title is the sentence). `npm --prefix web test` passes.

## Left to the builder

Exact tooltip sentences; a muted style for `where-none` if one is needed.

## Process lines

- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- When reaching `superpowers:finishing-a-development-branch`, run `/pick done P66` first, which closes the item and then finishes the branch.
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute <spec path>` in place of `superpowers:writing-plans`.
