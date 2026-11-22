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
- 2026-11-22: done. A fire confirm skipped by the daily cap or the owner's pause now saves `cloudSkipped: "limit" | "paused"` on the event (`failOpenEvent(..., stop)`; the router passes the same stop it logs). `firestore.rules` accept the field only from a primary, only in the pending → confirmed write, never at create; values `limit`, `paused` or null. The timeline reads "on-device → cloud limit reached, alert sent anyway" / "on-device → cloud AI paused, alert sent anyway" with the "On this laptop" badge (new `PathKind` `skipped`; the no-router tile fallback gets the same badge). A genuine failure keeps "cloud didn't answer". Tests: `npm --prefix web test` → 130 files, 1562 passed + 1 expected fail; `npm --prefix web run test:rules` → 168/168; `tsc --noEmit` clean; build ok. Final whole-branch review (fresh reviewer): no Critical/Important. Ruling: `CloudSkipped` is declared in `web/src/rules/model.ts` (same values as `CloudStop`) so `rules/` never imports `inference/`. Deferred minors: deploy rules before hosting (otherwise a capped write is denied and retried without the stop); no test of that retry; stale `failOpenEvent` doc comment; no fallback text for an unknown `cloudSkipped` value (rules make it unreachable); rules accept a verdict and `cloudSkipped` together (no client sends it). Spec: `docs/superpowers/specs/2026-11-22-p62-timeline-cloud-skipped-design.md`; plan: `docs/superpowers/plans/2026-11-22-p62-timeline-cloud-skipped.md`. Session: 1d58be8f-6223-4c95-a953-324ed3663a89.
- 2026-11-22: verified live. Firestore rules, then hosting, from master `80468d5` deployed to `hearthguard-2026` with the owner's OK; live bundle `index-nPKUzrcr.js` matches the local build.
