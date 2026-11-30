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
- 2026-11-30: done. Spec `docs/superpowers/specs/2026-11-30-p104-p82-review-minors-design.md`, plan `docs/superpowers/plans/2026-11-30-p104-p82-review-minors.md`. Native execution, one fresh whole-branch review (opus).
  - **1. `expireDemo(sweptUid, deps?)`** (`web/src/demo/useDemo.ts`). Swept guest signed in: notice and sign-out. Nobody signed in: notice only. Someone else signed in: nothing. `useHousehold` passes `uid`. RED: the "leaves someone else alone" test and `toHaveBeenCalledWith("g1")` failed, then passed.
  - **2. SignIn P82 tests** reset the demo store in `afterEach`. New guard test "starts each test without a leftover notice, even after a failed test". RED: a temporary throw in the 4th P82 test made the guard fail (`expected true to be false`). With `afterEach`, only the throwing test failed. The throw was removed and not committed.
  - **3. Dev clip server** (`web/vite/demoClips.ts`): stats the file and streams only the range. HEAD gets headers only, plus a weak `ETag` and `Last-Modified`. An `If-Range` that doesn't match gets the whole file (200). RED: 5 new tests failed, then passed. "If-Range matches → 206" passed before and after: today the server ignores If-Range and sends the range anyway, so this test guards against breaking that case.
  - **Final review:** 0 Critical, 1 Important, 4 Minor.
    - **Important, fixed:** a dropped request left the read stream's file open (`pipe` → `pipeline`). Test "closes the clip file when the browser drops the request (P104 review)" uses a real HTTP server; RED → GREEN.
    - **Deferred minors:**
      - If-Range matches a weak ETag (RFC 9110 wants strong; harmless in dev).
      - The Last-Modified If-Range match is an exact string compare.
      - The "demo ended" notice can flash under the busy button if a sweep lands mid-restart; the full reload clears it.
      - The `useDemo.test.tsx` `afterEach` resets through `startDemo`, not `clearDemoExpired`.
  - **Tests:** `cd web && npm test` → 184 files, 2635 passed, 1 expected fail. `npm run build` OK.
  - **Rulings:** Task 2 added a permanent guard test, because no existing later test could fail on a leaked flag.
