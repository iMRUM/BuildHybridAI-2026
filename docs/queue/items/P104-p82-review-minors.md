# P104 — P82 review minors

Status lives in the index (`../README.md`), not here.

## Why

P82's final whole-branch review left three minor findings in the "demo ended" flow and the dev clip server. None shows today, but the first guards against signing out the wrong guest during "Restart the demo".

## Sources

- `docs/superpowers/specs/2026-11-30-p82-demo-follow-ups-design.md`
- `docs/queue/items/P82-demo-follow-ups-expired-notice-resume-te.md` (Log, "Final review")
- `web/src/demo/useDemo.ts`, `web/src/household/useHousehold.ts`, `web/src/auth/SignIn.test.tsx`, `web/vite/demoClips.ts`

## Decided

Owner approved adding it (2026-11-30). Low priority. Fix the three:

1. `expireDemo` signs out whoever is signed in now, not the guest whose household vanished. Pass the swept uid and skip the sign-out unless `auth.currentUser?.uid` matches (the effect cleanup in `useHousehold` guards it today).
2. The P82 tests in `SignIn.test.tsx` reset the shared demo store at the end of each test, not in `afterEach`, so one failure leaks `expired` into later tests.
3. The dev clip middleware ignores HEAD and `If-Range`, and reads the whole file on every request (dev only).

## Open question

None.

## Done when

- Each of the three has a test that failed first and now passes, and `cd web && npm test` passes.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-30: added from P82's close-out, owner approved.
