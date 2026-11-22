# P66 — Decisions table says why the cloud was skipped

Status lives in the index (`../README.md`), not here.

## Why

After P63, a hub tile for a fire confirmation skipped at the daily cloud limit or while the owner paused the cloud reads "On this laptop" beside "Cloud limit reached, alert sent on-device". The hub's "Last 10 decisions" table, next to it, still lists the same check as `cloud · confirm · undecided`, with no reason. The two disagree, and "undecided" looks like a cloud failure. Two small P63 leftovers ride along: an ordering test that covers a capped confirm, and a readable badge tooltip.

## Sources

- `web/src/ui/hub/HybridStrip.tsx` (the "Last 10 decisions" table rows)
- `web/src/ui/hub/verdict.ts` (`stopOf`, `STOP_LEAD`, `decisionBadge`)
- `web/src/inference/router/cap.ts` (`STOP_REASON`, `CloudStop`)
- `web/src/ui/hub/SourceTile.tsx` (badge `title`, currently the raw badge code)
- `web/src/ui/hub/verdict.test.ts` ("a newer verdict wins over an older cap")
- `docs/queue/items/P63-own-badge-label-for-a-capped-or-paused.md` (Log: deferred minors)

## Decided

- Owner, 2026-11-22: queued from P63's final review ("go ahead with your recommendations").
- Reuse P58's wording: "Cloud limit reached" / "Cloud AI paused" (`STOP_LEAD`), not the raw router reason.

## Open question

Where the reason shows in the row: in place of `undecided` / `capped` / `skipped` in the outcome cell, or as an extra note beside it. Whether the where cell stays `cloud` for a check that never reached the cloud.

## Done when

- A capped or paused decision row (confirm, vision or audio) names the limit or the pause; a genuine cloud failure row does not.
- `verdict.test.ts` has a case where a newer verdict wins over an older capped confirm.
- The tile badge tooltip is readable text, not a raw code like `on-device`.
- All three tested in `web/src/ui/hub`; `npm --prefix web test` passes.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-22: added by `/superbrainstorming` from P63's final review.
