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
- 2026-11-22: done. (1) Router test "a refused capped write is retried without the stop and still alerts once (P68)": the existing outer catch retries `failOpenEvent` without the stop and with the same alert text, and emits once. The retry already existed, so this test passed at first; a mutation (catch passing "limit") made it fail. (2) The `failOpenEvent` doc comment covers the cap/pause case and the retry. (3) `decisionPath` falls back to "on-device → cloud skipped, alert sent anyway" for an unknown value (test). (4) `firestore.rules` refuse a non-null `cloudSkipped` together with a `cloud` verdict in one write (`cloudSkipped: null` with a verdict still allowed); covered by the new rules test. Rules deployed to `hearthguard-2026` from `464851f` with the owner's OK ("released rules firestore.rules"); hosting is unchanged and needs no deploy. Tests: `npm --prefix web test` → 130 files, 1570 passed + 1 expected fail; `npm --prefix web run test:rules` → 169/169; `tsc --noEmit` clean. Final whole-branch review (fresh reviewer): no Critical/Important. Deferred minors: the rules don't refuse a later `{ cloud }`-only write after a skip (no client sends it; the header comment overstates "never comes with"); a test comment names only one cause of a refusal; a long line in `decisionPath.ts`. Ruling: a write that commits on the server while the client promise rejects would give zero alerts; this existed before P68 and is out of scope. Spec: `docs/superpowers/specs/2026-11-22-p68-fail-open-write-hardening-design.md`; plan: `docs/superpowers/plans/2026-11-22-p68-fail-open-write-hardening.md`. Session: 7c0a8a59-d0fc-4071-92ff-98524e6ae89c.
- 2026-11-22: follow-up, the deferred minors fixed (owner: "go ahead with your recommendations"). `firestore.rules`: a `cloud` verdict write is now also refused once `cloudSkipped` is set, so the header line "never comes with a cloud verdict, in the same write or later" holds (new rules assertion failed first, then passed). Reworded the router test comment ("e.g. rules older than P62") and moved the `decisionPath` P68 note onto the comment line above. Tests: `npm --prefix web test` → 130 files, 1570 passed + 1 expected fail; `npm --prefix web run test:rules` → 169/169; `tsc --noEmit` clean. Rules redeployed to `hearthguard-2026`.
