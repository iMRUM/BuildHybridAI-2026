# P82 — Demo follow-ups: expired notice, resume test, dev Range (short design)

Approved by the owner 2026-11-30. Item: `docs/queue/items/P82-demo-follow-ups-expired-notice-resume-te.md`.

## Chain instructions

- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- When reaching `superpowers:finishing-a-development-branch`, run `/pick done P82` first.
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute <spec path>` in place of `superpowers:writing-plans`.
- UI copy goes through Impeccable `clarify` (owner memory).

## Why

P14's deferred minors. The nightly `sweepGuests` deletes a guest household older than 24 h: Storage, then the anonymous Auth user, then the doc. Today an open guest hub sees the doc vanish, `useHousehold` retries, `resolveHousehold`/`ensureHousehold` quietly recreates an **empty** guest household (the ID token is still valid for up to an hour), and later the token refresh fails and the SDK signs the guest out to `/signin` with no explanation.

## Goals

1. An open guest hub whose household was swept shows a plain "demo expired" message with "Try the demo".
2. A test resumes a half-finished seed.
3. The dev clip server answers Range requests.

Non-goals: a guest who reopens a closed tab days later (lands on sign-in as today); any hosted deploy.

## Approaches

- **A (picked): detect in the household watch, notice on the sign-in page.** When an anonymous user's own household (`hid === uid`) goes missing under `watchHousehold`, mark the demo expired in the `useDemo` store, sign out, and do not recreate. SignIn already has "Try the demo" and already reads the demo store; it shows a calm notice (role="status", not the red error banner). Nothing else deletes a guest household, so owners are never affected.
- B: a new `expired` HouseholdState shown in the hub. Rejected: every screen that renders household states would need the case.
- C: a server check (auth lookup) on load. Rejected: extra requests for a rare case.

## Design

- `web/src/demo/useDemo.ts`: an `expired` flag in the store (`markDemoExpired`, `useDemoExpired`, cleared by `startDemo` / `clearDemoError`).
- `web/src/household/useHousehold.ts`: on watch `null` for an anonymous user whose household id is their uid → `markDemoExpired()` and sign out instead of `retryHousehold()`. Also covers the listener ending with permission-denied after the SDK has already signed out.
- `web/src/auth/SignIn.tsx`: while expired, show the notice above "Try the demo" and do not bounce away. Copy (via `clarify`), draft: "This demo has expired. Demos last a day. Start a fresh one below."
- `web/src/demo/seed.test.ts`: a test that starts with a partial first run (some built-in overrides and some sources present, marker absent), runs `applyDemoSelection`, and checks it completes without duplicate writes of existing sources.
- `web/vite/demoClips.ts`: `Accept-Ranges: bytes`; `Range: bytes=a-b`, `a-` and `-n` → 206 with `Content-Range`; unsatisfiable → 416; unit tests on the range parser and middleware.

Left to the builder: exact helper names, test structure.
