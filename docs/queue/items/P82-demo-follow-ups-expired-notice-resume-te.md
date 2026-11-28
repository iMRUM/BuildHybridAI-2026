# P82 — Demo follow-ups: expired notice, resume test, dev Range

Status lives in the index (`../README.md`), not here.

## Why

Leftovers from P14: when sweepGuests removes a guest household that is still open, the guest gets no "demo expired" message; there is no test for resuming a half-finished demo seed; the dev clip server has no HTTP Range support (Safari in dev only).

## Sources

- `docs/queue/items/P14-try-the-demo-household.md` (Log, deferred minors)
- `web/src/demo/`
- `functions/` (sweepGuests)

## Decided

Owner approved adding it (2026-11-28). Low priority.

## Open question

What should an expired guest see, and how does the app detect the household is gone?

## Done when

- An open guest hub whose household was swept shows a plain "demo expired" message with "Try the demo" again.
- A test resumes a half-finished seed.
- The dev clip server answers Range requests.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-28: added from P14's new work, owner approved.
