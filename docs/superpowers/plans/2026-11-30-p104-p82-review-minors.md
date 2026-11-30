# P104 P82 Review Minors Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix P82's three review minors: `expireDemo` acts only for the swept guest, P82 SignIn tests reset in `afterEach`, the dev clip server handles HEAD/If-Range and reads only the bytes served.

**Architecture:** Three independent edits in `web/`: `src/demo/useDemo.ts` (+ caller `src/household/useHousehold.ts`), `src/auth/SignIn.test.tsx`, `vite/demoClips.ts`.

**Tech Stack:** TypeScript, React, Vitest, Vite dev middleware (Node `fs`).

**Spec:** `docs/superpowers/specs/2026-11-30-p104-p82-review-minors-design.md`

## Global Constraints

- English UI; no visible UI change. Dev-only change for the clip server (hosted untouched).
- All commands run from `web/`. Full suite: `npm test`.

## Review Focus

1. A restart in flight (nobody signed in yet) when the old guest's sweep lands: notice shows, no sign-out; SignIn's "anyone signed in clears the notice" ends it. Covered by Task 1's "nobody signed in" test.
2. `If-Range` holding a matching ETag must still get the range (206), not a 200. Task 3 test.
3. HEAD with a Range header: 206 headers, no body. Task 3 test.
4. A clip read error mid-stream in dev: stream error ends the response instead of hanging (`res.destroy`/`end` on `error`). Not tested (dev only); reviewer checks.
5. `useHousehold` passes the uid of the hook's user, not the household id (they are equal for a swept guest; pass `uid`). Task 1 test asserts the argument.

---

### Task 1: `expireDemo` acts only for the swept guest

**Files:** Modify `web/src/demo/useDemo.ts`, `web/src/household/useHousehold.ts:68`. Test `web/src/demo/useDemo.test.tsx`, `web/src/household/useHousehold.test.ts`, `web/src/auth/SignIn.test.tsx` (call sites).

**Interfaces:** Produces `export type ExpireDeps = { currentUid(): string | null | undefined; signOut(): Promise<void> }` and `expireDemo(sweptUid: string, deps?: ExpireDeps): Promise<void>`; default deps read `auth.currentUser?.uid` and call Firebase `signOut(auth)`.

- [ ] **Step 1: Failing tests** in `useDemo.test.tsx` `describe("expireDemo (P82)")`, updating the two existing tests to `expireDemo("g1", { currentUid: () => "g1", signOut })`, plus:
  - `"signs out only the guest whose household was swept"`: `currentUid: () => "g1"` → `signOut` called once, `demoExpired()` true.
  - `"with nobody signed in, shows the notice without signing out"`: `currentUid: () => null` → `signOut` not called, `demoExpired()` true.
  - `"leaves someone else alone: no notice, no sign-out (P104)"`: `currentUid: () => "g2"` → `signOut` not called, `demoExpired()` false.
  - Each test ends state via `afterEach(async () => startDemo(false, deps))` or equivalent reset (expired false).
  In `useHousehold.test.ts`, the swept test asserts `expect(expireDemo).toHaveBeenCalledWith("g1")`.
- [ ] **Step 2: Run** `npx vitest run src/demo/useDemo.test.tsx src/household/useHousehold.test.ts` → the "someone else" test and `toHaveBeenCalledWith("g1")` FAIL.
- [ ] **Step 3: Implement**: no-op when `currentUid()` is a uid other than `sweptUid`; set notice; sign out only when `currentUid() === sweptUid`. `useHousehold` calls `expireDemo(uid)`. Update SignIn.test.tsx calls to `expireDemo("g1", { currentUid: () => null, signOut: async () => {} })`.
- [ ] **Step 4: Run** same command → PASS; `npx tsc -b --noEmit` (or `npm run build` typecheck) clean.
- [ ] **Step 5: Commit** `fix(P104): expireDemo acts only for the swept guest`.

### Task 2: P82 SignIn tests reset in `afterEach`

**Files:** Modify `web/src/auth/SignIn.test.tsx` (P82 describe).

- [ ] **Step 1: Fail-first by hand**: add a temporary `throw new Error("boom")` right after `await expireDemo(...)` in "says the demo ended, calmly…"; run `npx vitest run src/auth/SignIn.test.tsx`; expect that test plus a leak failure in a later test (e.g. "drops the notice…" still passes but a later non-expired assertion, or "review: anyone signing in…" if order exposes it). Record the output in the item Log. If no later test fails from the leak, add test `"starts each test without a leftover notice"` as the last in the block: `expect(demoExpired()).toBe(false)` before any `expireDemo` call — it fails with the temporary throw.
- [ ] **Step 2: Implement**: `afterEach(() => { clearDemoError(); clearDemoExpired(); })` in the P82 describe; remove the end-of-test `startDemo(false, fresh)` / `clearDemoError()` lines that only reset state.
- [ ] **Step 3: Run** with the temporary throw still in → only the throwing test fails. Remove the throw, run → all PASS.
- [ ] **Step 4: Commit** `test(P104): P82 SignIn tests reset the demo store in afterEach`.

### Task 3: Dev clip server: HEAD, If-Range, ranged reads

**Files:** Modify `web/vite/demoClips.ts`. Test `web/vite/demoClips.test.ts`.

**Interfaces:** `serve()` test helper gains `method` and extra headers: `serve(range?: string, extra?: { method?: string; headers?: Record<string,string> })`.

- [ ] **Step 1: Failing tests** in "dev clip server Range requests":
  - `"answers HEAD with the headers and no body"`: `method: "HEAD"` → 200, `Content-Length` = size, `body` 0.
  - `"answers HEAD for a range with 206 headers and no body"`: `bytes=0-99`, HEAD → 206, `Content-Length` 100, body 0.
  - `"sends an ETag and Last-Modified"`: both headers present, ETag starts with `W/"`.
  - `"serves the range when If-Range matches the ETag"`: first GET to read ETag; then `bytes=0-99` + `if-range: <etag>` → 206.
  - `"serves the whole file when If-Range does not match"`: `if-range: W/"stale"` → 200, body = size.
  - `"reads only the bytes it serves, not the whole file"`: `vi.mock("node:fs", …)` wraps `readFileSync` in a `vi.fn` passthrough; after a `bytes=0-99` request, `readFileSync` not called.
- [ ] **Step 2: Run** `npx vitest run vite/demoClips.test.ts` → new tests FAIL.
- [ ] **Step 3: Implement**: `statSync` for size/mtime; `ETag = W/"<size>-<mtimeMs as base36>"`, `Last-Modified = mtime.toUTCString()`; If-Range present and equal to neither ETag nor Last-Modified → ignore Range; HEAD → `res.end()` after `writeHead`; GET → `createReadStream(file, { start, end }).pipe(res)` with `error` → `res.destroy()`. `generateBundle` keeps `readFileSync`.
- [ ] **Step 4: Run** same → PASS (existing Range tests too).
- [ ] **Step 5: Commit** `fix(P104): dev clip server handles HEAD and If-Range, reads only the range`.

### Task 4: Full suite

- [ ] Run `npm test` and `npm run build` in `web/` → all pass.
