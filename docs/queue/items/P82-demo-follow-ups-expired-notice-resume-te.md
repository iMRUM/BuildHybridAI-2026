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
- 2026-11-30: done (session 099f9e27-eebd-406c-bd43-e6588aaac0b8). Spec `docs/superpowers/specs/2026-11-30-p82-demo-follow-ups-design.md`, plan `docs/superpowers/plans/2026-11-30-p82-demo-follow-ups.md`.
  - **Expired notice:** `watchHousehold` now passes `gone` only when the server confirms the doc was deleted (not from cache, not permission-denied). For an anonymous user's own household, `useHousehold` calls `expireDemo()` (flag in the useDemo store + sign-out) instead of recreating an empty household. SignIn shows a `role="status"` `.banner.info`: "Your demo has ended. Demos are cleared after 24 hours, so choose Try the demo to start a new one." (Impeccable clarify). Starting a demo or any sign-in clears it; an error banner wins over it.
  - **Resume test:** two `seed.test.ts` tests interrupt a real seed (during the built-in overrides; between cameras) and rerun it; mutating the "already have this camera" check makes the second one fail.
  - **Dev Range:** `web/vite/demoClips.ts` `parseRange`: single `bytes=` ranges get 206 + `Content-Range`, ends clamped, unsatisfiable gets 416 `bytes */size`, other headers get the whole file; `Accept-Ranges: bytes` always.
  - **Verified:** `cd web && npm test` → 183 files, 2593 passed + 1 expected fail; `npx tsc -b` clean. (One earlier full run had `NodeScreen.test.tsx` P78 "live" fail once; it passed 3/3 alone and on the next full runs. Untouched file, flaky under load.) Live in dev with the auth/firestore/storage emulators: a guest on /hub, then the emulator deletes the auth user and `households/<uid>` (sweep order) → the tab lands on `/signin?next=/hub` with the notice; "Try the demo" opens the camera picker. `curl` on the dev server: `Range: bytes=0-99` → 206 `bytes 0-99/1199552`; no Range → 200 with `Accept-Ranges`; `bytes=999999999-` → 416.
  - **Final review** (fresh opus reviewer): 0 Critical, 2 Important, both fixed with tests that failed first: a permission-denied listener (e.g. App Check refresh) would have ended a live demo; the notice could come back after a later Google sign-in and sign-out. Deferred minors: `expireDemo` signs out the current user without checking it is the swept uid (the effect cleanup guards it today); the SignIn P82 tests reset the shared store at the end rather than in `afterEach`; the dev clip middleware ignores HEAD/`If-Range` and reads the whole file per request (dev only). Spec wording corrected here: the permission-denied path is deliberately not treated as expiry.
  - Not covered (non-goal): a guest who reopens a closed tab after the sweep lands on sign-in with no notice.
