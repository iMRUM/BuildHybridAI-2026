# P68 — Fail-open write hardening (P62 minors)

Status lives in the index (`../README.md`), not here.

## Why

P62's final review left four small gaps around the new `cloudSkipped` field. None is visible today, but each could make the timeline wrong after a future change or a bad deploy order: a refused skip write falls back silently, a doc comment is stale, an unexpected value would print "undefined", and the rules accept a cloud verdict and a skip reason in one write.

## Sources

- `web/src/inference/router/router.ts` (`write()` catch path, `confirm` cap branch)
- `web/src/inference/router/router.test.ts` (fail-open tests, `failOpenEvent.mockRejectedValueOnce`)
- `web/src/rules/eventsRepo.ts` (`failOpenEvent` doc comment)
- `web/src/ui/hub/decisionPath.ts` (`SKIPPED` map)
- `firestore.rules` (`isPrimaryEventUpdate`), `web/test/firestore.rules.test.ts`
- `docs/queue/items/P62-timeline-names-why-the-cloud-was-skipped.md` (Log: deferred minors)

## Decided

- Owner, 2026-11-22: queued from P62's final review ("go ahead with your recommendations").
- Fallback wording for an unknown value: "cloud skipped".

## Open question

None of substance. Whether the retry after a refused skip write should keep the alert text unchanged (expected: yes).

## Done when

- A router test: a capped `failOpenEvent(..., stop)` that rejects is retried without the stop, and the alert is still emitted.
- The `failOpenEvent` doc comment covers the cap and pause case.
- `decisionPath` shows "on-device → cloud skipped, alert sent anyway" for an unknown `cloudSkipped` value (tested).
- `firestore.rules` refuse `cloud` (a verdict) and `cloudSkipped` in the same write; covered by `npm --prefix web run test:rules`; rules deployed to `hearthguard-2026` with the owner's OK.
- `npm --prefix web test` passes.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-22: added by `/superbrainstorming` from P62's final review.
