# P21 Sign-in return and shell polish Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Signed-out deep links survive sign-in; sign-out failure and household errors are shown in plain words with Retry; the untested sign-in paths get tests.

**Architecture:** The return target travels as `/signin?next=<encoded path+query>`, validated by a pure `safeReturnTo`. Household errors are classified by a pure `classifyHouseholdError`; a module-level retry signal (`retryHousehold()`) re-runs every `useHousehold` instance in place, so the header, the hub and the debug screens all recover together without changing their call sites.

**Tech Stack:** Vite + React 19, react-router, Firebase JS SDK, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-11-18-p21-sign-in-return-design.md`

## Global Constraints

- English UI. No secrets or PII in the repo.
- Exact copy:
  - Sign-out failure: `Couldn't sign out. Check your connection and try again.`
  - denied: `This device couldn't be verified. Reload the page, or try another browser.`
  - offline: `You're offline. Hearthguard will set up your household when you reconnect.`
  - other: `Couldn't set up your household. Please try again.`
- No open redirect: only same-app paths; everything else → `/`.
- Test command: `npm --prefix web test` (run from the worktree root).
- Do not create another worktree. At finishing, run `/pick done P21` first.

## Review Focus

- `next=//evil.com` or `next=/\evil.com` (protocol-relative / backslash) → must land on `/`. Test in Task 1.
- `next=%E0%A4%A` (malformed percent-encoding left after URLSearchParams) or `next=/signin?next=...` (loop) → `/`. Test in Task 1.
- Return-to after **guest** sign-in, not just Google → same target. Test in Task 1.
- Retry pressed while a retry is already running → no stale error overwrites the later success (existing `current` guard; Task 2 test asserts final state is ready).
- Sign-out failure followed by a successful second attempt → message cleared. Test in Task 3.

---

### Task 1: Return-to through sign-in

**Files:**
- Create: `web/src/auth/returnTo.ts`, `web/src/auth/returnTo.test.ts`
- Modify: `web/src/auth/RequireAuth.tsx`, `web/src/auth/SignIn.tsx`
- Test: `web/src/App.test.tsx`

**Interfaces:**
- Produces: `safeReturnTo(next: string | null | undefined): string`; `signInPath(target: string): string` (returns `/signin` when target is `/`, else `/signin?next=` + `encodeURIComponent(target)`).

- [ ] **Step 1: Write failing unit tests** in `returnTo.test.ts`:
  - `safeReturnTo("/node?x=1")` → `"/node?x=1"`; `safeReturnTo("/alerts/h1/e1")` → `"/alerts/h1/e1"`.
  - `→ "/"` for each of: `null`, `""`, `"node"`, `"//evil.com"`, `"/\\evil.com"`, `"https://evil.com"`, `"javascript:alert(1)"`, `"/signin"`, `"/signin?next=/hub"`, `"/%E0%A4%A"` (decodeURIComponent throws).
  - `signInPath("/")` → `"/signin"`; `signInPath("/node?x=1")` → `"/signin?next=%2Fnode%3Fx%3D1"`.
- [ ] **Step 2: Run** `npm --prefix web test -- src/auth/returnTo` — FAIL (module missing).
- [ ] **Step 3: Implement** `returnTo.ts`. Accept only strings starting with `/` whose second char is not `/` or `\`, containing no `\`, whose `decodeURIComponent` succeeds, and whose pathname is not `/signin`.
- [ ] **Step 4: Run** — PASS.
- [ ] **Step 5: Write failing component tests** in `App.test.tsx` (`describe("sign-in return")`). Make the auth mocks drive a re-render: render signed-out at the deep link, click the button, then `rerender` with a user (the mocked `signInWithPopup`/`signInAnonymously` resolve).
  - Google: start `/node?x=1` → click "Sign in with Google" → rerender signed in → heading "Camera node" visible, and a test-only `<LocationProbe/>` (renders `useLocation().pathname + search` in `data-testid="loc"`) shows `/node?x=1`.
  - Guest: start `/alerts/h1/e1` → click "Continue as guest" → `signInAnonymously` called → rerender signed in → heading "Alert"; loc `/alerts/h1/e1`.
  - Bad target: start `/signin?next=//evil.com` signed in → loc `/`.
  - Popup blocked: `signInWithPopup` rejects `{ code: "auth/popup-blocked" }` → alert text matches `/blocked the sign-in window/`, button enabled.
  - Place `LocationProbe` by rendering it as a sibling of `<AppRoutes/>` inside `MemoryRouter` in `tree()`.
- [ ] **Step 6: Run** — return-to tests FAIL (land on `/`).
- [ ] **Step 7: Implement:** `RequireAuth` uses `useLocation()` and `<Navigate to={signInPath(pathname + search)} replace />`. `SignIn` reads `useSearchParams()` and navigates to `safeReturnTo(params.get("next"))` when signed in.
- [ ] **Step 8: Run** `npm --prefix web test` — all PASS.
- [ ] **Step 9: Commit** `feat(p21): sign-in returns to the deep link`.

### Task 2: Plain household errors with Retry

**Files:**
- Create: `web/src/household/errors.ts`, `web/src/household/errors.test.ts`
- Modify: `web/src/household/useHousehold.ts`, `web/src/household/useHousehold.test.ts`, `web/src/ui/shell/Layout.tsx`, `web/src/App.test.tsx`

**Interfaces:**
- Produces:
  - `type HouseholdErrorKind = "denied" | "offline" | "other"`
  - `classifyHouseholdError(e: unknown, online?: boolean): HouseholdErrorKind` (`online` defaults to `navigator.onLine`)
  - `HOUSEHOLD_ERROR_TEXT: Record<HouseholdErrorKind, string>` (copy from Global Constraints)
  - `HouseholdState` error variant becomes `{ status: "error"; kind: HouseholdErrorKind; message: string }` (`message` = raw text, kept for debugging / `title` attr)
  - `retryHousehold(): void` exported from `useHousehold.ts`; `useHousehold(user)` signature unchanged.

- [ ] **Step 1: Failing tests** `errors.test.ts`:
  - `{code:"permission-denied"}`, `{code:"unauthenticated"}`, `{code:"appCheck/fetch-status-error"}`, `{message:"... App Check token ..."}` → `"denied"`.
  - `{code:"unavailable"}`, `{code:"auth/network-request-failed"}`, `(new Error("x"), false)` → `"offline"`.
  - `new Error("boom")` with online `true` → `"other"`; `"str"` → `"other"`.
  - Denied wins over offline when both apply (`{code:"permission-denied"}`, `false`) → `"denied"`.
- [ ] **Step 2: Run** — FAIL. **Step 3: Implement** `errors.ts` (case-insensitive check for `app check`/`appcheck` in code or message). **Step 4: Run** — PASS.
- [ ] **Step 5: Failing hook test** in `useHousehold.test.ts`: `ensureHousehold` rejects once with `{code:"unavailable"}`, then resolves `hh("u1")`. Expect state `{status:"error", kind:"offline"}`; `act(() => retryHousehold())`; state goes `loading` then `ready`; `ensureHousehold` called twice.
- [ ] **Step 6: Run** — FAIL. **Step 7: Implement:** module-level counter + listener set; `retryHousehold` bumps and notifies; hook reads it via `useSyncExternalStore` and includes it in the effect deps. Key the stored entry by `uid` and attempt so a retry shows `loading` until the new result. **Step 8: Run** — PASS.
- [ ] **Step 9: Failing component test** in `App.test.tsx` (replace "shows a household error"): mocked `useHousehold` returns `{status:"error", kind:"denied", message:"x"}` → header shows the denied copy and a "Retry" button; clicking calls `retryHousehold` (mock it in the existing `vi.mock("./household/useHousehold", ...)`).
- [ ] **Step 10: Implement** in `Layout.tsx`: error → `HOUSEHOLD_ERROR_TEXT[kind]` plus `<button onClick={retryHousehold}>Retry</button>`. **Step 11: Run** `npm --prefix web test` — PASS (fix any other test or screen that constructs the error variant; `tsc --noEmit` via `npm --prefix web run build` must pass).
- [ ] **Step 12: Commit** `feat(p21): household errors in plain words with Retry`.

### Task 3: Sign-out failure and storage-blocked picker

**Files:**
- Modify: `web/src/ui/shell/Layout.tsx`, `web/src/App.test.tsx`

**Interfaces:** none new.

- [ ] **Step 1: Failing tests** in `App.test.tsx`:
  - `signOut` mock rejects once → click "Sign out" → `role="alert"` with the sign-out copy; "Ada" still shown. Second click (mock resolves) → alert gone.
  - Storage blocked: `vi.spyOn(Storage.prototype, "getItem")` and `setItem` throw → render `/` → three mode links; clicking "Hub" shows heading "Hub". Restore spies.
- [ ] **Step 2: Run** — sign-out test FAILS (storage test may already pass; that's fine, it pins existing behaviour).
- [ ] **Step 3: Implement** sign-out in `Layout`: async handler, clears the message first, catches failure → sets the copy; render `<p role="alert" className="error">` in the header.
- [ ] **Step 4: Run** `npm --prefix web test` and `npm --prefix web run build` — PASS.
- [ ] **Step 5: Commit** `feat(p21): sign-out failure is reported`.
