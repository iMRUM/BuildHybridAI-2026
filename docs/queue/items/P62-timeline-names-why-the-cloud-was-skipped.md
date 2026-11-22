# P62 — Timeline names why the cloud was skipped

Status lives in the index (`../README.md`), not here.

## Why

P58 made the tiles, the text assistants and a hub banner name the daily cloud limit or the owner's pause. Still, when a fire confirmation is skipped for either reason, the event timeline still says "on-device → cloud didn't answer, alert sent anyway". That suggests the cloud was asked and failed. The saved event has no field saying why the cloud was not asked.

## Sources

- `web/src/ui/hub/decisionPath.ts` (the `fail-open` path text)
- `web/src/rules/eventsRepo.ts` (`failOpenEvent`)
- `web/src/inference/router/router.ts` (confirm cap path, `STOP_REASON`, `cloudStop`)
- `web/src/inference/router/cap.ts` (`CloudStop`)
- `firestore.rules` (event update rules: `hasOnly([...])` for owner updates)
- `docs/queue/items/P58-clear-messages-at-the-cloud-cap-and-when.md` (Log: final review)

## Decided

- Owner, 2026-11-22: queued from P58's final review.
- Reuse P58's wording: "Cloud limit reached" / "Cloud AI paused".

## Open question

What the fail-open event stores (a `cloudSkipped: "limit" | "paused"` field or similar) and how the rules allow it without opening other fields. Also how the timeline line reads, for example "on-device → cloud limit reached, alert sent anyway".

## Done when

- A fire confirm skipped at the daily cap or while `cloud_enabled=false` shows a timeline line that names the stop. A genuine cloud failure still says "cloud didn't answer". Both are tested.
- Firestore rules tests (`npm --prefix web run test:rules`) cover the new field. The rules are deployed to `hearthguard-2026`.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-22: added by `/superbrainstorming` from P58's final review.
