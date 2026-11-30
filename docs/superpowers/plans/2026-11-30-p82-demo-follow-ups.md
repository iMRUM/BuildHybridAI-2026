# P82 Demo follow-ups Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tell a guest whose demo was swept that it expired, prove a half-finished seed resumes, and give the dev clip server Range support.

**Architecture:** `useHousehold` treats a vanished own household of an anonymous user as "demo expired": it calls `expireDemo()` (useDemo store flag + sign-out) instead of recreating an empty household. SignIn shows a calm notice from that flag above "Try the demo". The Vite dev middleware parses `Range` and answers 206/416.

**Tech Stack:** TypeScript, React, Vite, Vitest, Firebase JS SDK.

**Spec:** `docs/superpowers/specs/2026-11-30-p82-demo-follow-ups-design.md`

## Global Constraints

- English UI. Notice copy draft: "This demo has expired. Demos last a day. Start a fresh one below." (final wording via Impeccable `clarify`).
- The notice is `role="status"`, not the red `banner error`.
- No hosted deploy. Tests: `cd web && npm test` (vitest), `npx tsc -b` clean.
- No new worktree; commits on branch `P82-demo-follow-ups-expired-notice-resume-te`.

## Review Focus

- A signed-in (non-anonymous) owner whose household doc vanishes must still go through `retryHousehold()`, never `expireDemo()` → test in Task 3.
- An anonymous guest whose watched household is not their own (hid ≠ uid) is not expired → test in Task 3.
- Starting a new demo after expiry clears the notice → test in Task 3 (startDemo clears it) and Task 4 (SignIn hides it).
- A malformed or unsatisfiable Range (`bytes=999999999-`) gets 416 with `Content-Range: bytes */<size>`, not a crash → test in Task 1.
- A Range end past the file size is clamped to the last byte → test in Task 1.

---

### Task 1: Range support in the dev clip server

**Files:**
- Modify: `web/vite/demoClips.ts`
- Test: `web/vite/demoClips.test.ts`

**Interfaces:**
- Produces: `export function parseRange(header: string | undefined, size: number): { start: number; end: number } | "unsatisfiable" | null` (null = no/ignored header → full 200).

- [ ] **Step 1: Write failing tests** in `demoClips.test.ts`:
  - `parseRange` table: `(undefined, 100) → null`; `("bytes=0-9",100) → {0,9}`; `("bytes=90-",100) → {90,99}`; `("bytes=-10",100) → {90,99}`; `("bytes=50-500",100) → {50,99}`; `("bytes=100-",100) → "unsatisfiable"`; `("bytes=5-2",100) → "unsatisfiable"`; `("items=0-1",100) → null`; `("bytes=0-1,5-6",100) → null` (multi-range ignored, full body).
  - Middleware: `Range: bytes=0-99` on `/demo/fall-hold.mp4` → status 206, `Content-Range: bytes 0-99/<size>`, `Content-Length: 100`, body 100 bytes, `Accept-Ranges: bytes`. No Range → 200 with `Accept-Ranges: bytes`. `bytes=999999999-` → 416 with `Content-Range: bytes */<size>`. Extend `FakeRes` to record the status code.
- [ ] **Step 2:** `npx vitest run vite/demoClips.test.ts` → FAIL (parseRange not exported).
- [ ] **Step 3:** Implement `parseRange` and use it in the middleware (slice the read buffer).
- [ ] **Step 4:** Same command → PASS.
- [ ] **Step 5:** Commit `feat(P82): dev clip server answers Range requests`.

### Task 2: Resume a half-finished seed (test)

**Files:**
- Test: `web/src/demo/seed.test.ts` (fix `web/src/demo/seed.ts` only if the test exposes a bug)

- [ ] **Step 1:** Add `it("resumes a half-finished first run: finishes the overrides and cameras without re-adding what exists")`: pre-populate `existing` with `rules/unattended-fire`, `rules/fire-attended` (marker `rules/baby-crying` absent), and the first two sources of `DEFAULT_DEMO_SELECTION`; run `seedDemo(db, "g1")`. Assert: `has("rules/baby-crying")`; every default source exists; `savedIds()` equals the default selection minus the two pre-existing; `deleteSource` not called; `updateSettings` and `savePresence` called once (firstRun reruns); the last `setBuiltinOverride` call is `baby-crying`.
- [ ] **Step 2:** Run `npx vitest run src/demo/seed.test.ts`. Expected PASS (the code already handles it); if FAIL, fix seed.ts minimally and note it in the commit.
- [ ] **Step 3:** Commit `test(P82): a half-finished demo seed resumes`.

### Task 3: Expired-demo detection

**Files:**
- Modify: `web/src/demo/useDemo.ts`, `web/src/household/useHousehold.ts`
- Test: `web/src/demo/useDemo.test.tsx`, `web/src/household/useHousehold.test.ts`

**Interfaces:**
- Produces in `useDemo.ts`: `export function expireDemo(signOut: () => Promise<void> = () => fbSignOut(auth)): Promise<void>` (sets the flag, notifies, then signs out; a sign-out failure is logged, not thrown); `export function demoExpired(): boolean`; `export function useDemoExpired(): boolean`. `startDemo` clears the flag at start; `clearDemoError()` does NOT clear it.
- `useHousehold`: in the watch callback, `h === null && isAnonymous && household.id === uid` → `void expireDemo()`; otherwise unchanged `retryHousehold()`.

- [ ] **Step 1: Failing tests.**
  - useDemo: `expireDemo(fakeSignOut)` → `demoExpired()` true, fakeSignOut called once; then `startDemo(false, deps)` → `demoExpired()` false. A rejecting fakeSignOut leaves the flag true and does not throw.
  - useHousehold (mock `../demo/useDemo` with `expireDemo: vi.fn(async () => {})`; capture the `watchHousehold` callback): anonymous `u1` with household `g`=`u1`, callback(null) → `expireDemo` called, `resolveHousehold` called only once (no retry). Non-anonymous user, callback(null) → `expireDemo` not called, `resolveHousehold` called twice. Anonymous `u1` watching household `other`, callback(null) → not expired, retried.
- [ ] **Step 2:** `npx vitest run src/demo/useDemo.test.tsx src/household/useHousehold.test.ts` → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Same command → PASS.
- [ ] **Step 5:** Commit `feat(P82): a swept guest household ends the demo instead of recreating it`.

### Task 4: The notice on SignIn

**Files:**
- Modify: `web/src/auth/SignIn.tsx`, `web/src/demo/demo.css` or the sign-in CSS only if the existing `banner` style needs a non-error variant
- Test: `web/src/auth/SignIn.test.tsx`

**Interfaces:** Consumes `useDemoExpired()` from Task 3.

- [ ] **Step 1:** Run Impeccable `clarify` on the notice copy; record the final text.
- [ ] **Step 2: Failing tests:** with `expireDemo(async () => {})` called first and no user, SignIn renders a `role="status"` element with the final copy and the "Try the demo" button; no `role="alert"`. After clicking "Try the demo" (fake startDemo that calls the real store's clear via `startDemo(false, fakeDeps)`), the status is gone. A demo error shown at the same time wins (alert shown, status hidden).
- [ ] **Step 3:** `npx vitest run src/auth/SignIn.test.tsx` → FAIL.
- [ ] **Step 4:** Implement: `const expired = useDemoExpired();` render `<p role="status" className="banner">…</p>` when `expired && !(error ?? demoFailed ?? codeError)`.
- [ ] **Step 5:** PASS; then full `npm test` and `npx tsc -b` clean.
- [ ] **Step 6:** Commit `feat(P82): sign-in says when a demo expired`.

### Task 5: Live check in dev

- [ ] Run the dev server against emulators, start a demo, delete `households/<uid>` and the auth user in the emulator; the tab lands on sign-in with the notice. Also `curl -sI -H 'Range: bytes=0-99' http://localhost:<port>/demo/fall-hold.mp4` → `206`. Record results for the item Log.
