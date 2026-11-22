# P63 — Own badge label for a capped or paused fire check

Status lives in the index (`../README.md`), not here.

## Why

After P58, a tile for a fire confirmation skipped at the daily cloud limit, or while the owner paused the cloud, shows the `cloud ?` badge. That badge's visible label is "Cloud didn't answer", right beside "Cloud limit reached, alert sent on-device". "Didn't answer" suggests the cloud was asked.

## Sources

- `web/src/ui/hub/where.ts` (badge labels)
- `web/src/ui/hub/verdict.ts` (`decisionBadge`, `stopOf`, the `undecided` case)
- `web/src/ui/hub/SourceTile.tsx` (renders the badge label)
- `docs/queue/items/P58-clear-messages-at-the-cloud-cap-and-when.md` (Log: deferred minors)

## Decided

- Owner, 2026-11-22: queued from P58's final review.

## Open question

Should a capped or paused confirm get its own badge (for example "Cloud skipped", or "Not sent to cloud"), or no badge at all, as P58 did for skipped sound and camera checks?

## Done when

- A tile for a confirm skipped at the cap or pause never shows "Cloud didn't answer". A real cloud failure still does. Both are tested in `web/src/ui/hub/verdict.test.ts` / `where.test.ts`.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-22: added by `/superbrainstorming` from P58's final review.
- 2026-11-22: done. Owner chose to reuse the on-device badge ("On this laptop"). `decisionBadge` (`web/src/ui/hub/verdict.ts`) gives an undecided confirm with a cloud stop reason (daily cap or paused, via `stopOf`) `on-device`; any other undecided confirm keeps `cloud ?` ("Cloud didn't answer"). Tests: `verdict.test.ts` (P58 cap/paused expectations now `on-device`; new: label never "Cloud didn't answer", unrelated reason keeps `cloud ?`, dismissed/confirmed with a stop reason keep `cloud ✗`/`cloud ✓`), `components.test.tsx` (SourceTile from a capped confirm shows "On this laptop", not "Cloud didn't answer"). `npm --prefix web test` → 130 files, 1526 passed, 1 expected fail; `tsc --noEmit` clean. Final whole-branch review (fresh opus reviewer): 0 critical, 0 important; deferred minors: the ordering test uses a capped vision, not a capped confirm; HybridStrip "Last 10 decisions" shows a capped confirm as `undecided` without its reason; tile badge tooltip is the raw code. Event timeline still shows "Cloud didn't answer" for the same alert (stored event lacks the skip reason; P62). Spec: `docs/superpowers/specs/2026-11-22-p63-capped-confirm-badge-design.md`. Plan: `docs/superpowers/plans/2026-11-22-p63-capped-confirm-badge.md`. Session `15a4e255-e52c-4203-8828-171688775df7` (not dispatched).
