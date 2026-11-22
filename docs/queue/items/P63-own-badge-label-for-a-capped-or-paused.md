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
