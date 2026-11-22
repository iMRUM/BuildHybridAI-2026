# P54 Phone Sign-in QR Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A phone whose Chrome holds another Google account signs in by scanning the hub's pairing QR (one-time code → custom token), with an Incognito/QR hint when the Google popup fails.

**Architecture:** Two callables in `functions/src/signInCodes.ts` (create stores only a SHA-256 of a random code; redeem consumes it in a transaction and returns a custom token). The hub appends `#signin=<code>` to its pairing URL; the phone's `AuthProvider` redeems it before routing. A shared hint shows after the popup closes or stalls.

**Tech Stack:** Firebase Functions v2 (onCall, App Check), firebase-admin Auth/Firestore, React 19 + Vite, Vitest, Firebase emulators.

**Spec:** `docs/superpowers/specs/2026-11-22-p54-phone-sign-in-design.md`

## Global Constraints

- English UI copy. No secrets in the repo.
- Both callables `enforceAppCheck: true`, region `us-central1`.
- Code: 32 random bytes, base64url. Stored doc id: hex SHA-256 of the code. TTL: 10 minutes. Single use.
- Collection `signInCodes` is never client-readable or writable (catch-all deny already in `firestore.rules`).
- The code travels only in the URL fragment: `…/node?hid=…&source=…#signin=<code>`.
- Popup hint timeout: 20 s.
- Develop against emulators; deploy is the last task.
- Process: already in the item's worktree, no new worktree. Before `superpowers:finishing-a-development-branch`, run `/pick done P54`. Ask choices/approvals with `AskUserQuestion`.

## Review Focus

- A code redeemed twice concurrently (two scans): exactly one gets a token, the other `code-used`. → Task 1 emulator test.
- A code that arrives with junk (`#signin=` empty, `#signin=%%`, extra fragment params): no redeem call for empty; malformed → `bad-request`, sign-in page shows the error, app still loads. → Task 1 unit test + Task 2 test.
- Redeem fails offline / function error: `loading` must end and the fragment must be cleared (no infinite "Loading…", no retry loop on reload). → Task 2 test.
- Hub minting fails (offline, App Check): the QR still shows the plain link. → Task 3 test.
- Code expires while the hub panel stays open: a fresh code is minted before or at expiry. → Task 3 test (fake timers).

---

### Task 1: Sign-in code callables

**Files:**
- Create: `functions/src/signInCodes.ts`
- Create: `functions/src/signInCodes.test.ts`
- Create: `functions/test/signInCodes.emulator.test.ts`
- Modify: `functions/src/index.ts` (export two callables)
- Modify: `web/test/firestore.rules.test.ts` (signInCodes deny)

**Interfaces:**
- Consumes: `Caller` from `functions/src/members.ts`.
- Produces:
  - `export type SignInCodeErrorCode = "unauthenticated" | "anonymous" | "bad-request" | "code-invalid" | "code-used" | "code-expired"`
  - `export class SignInCodeError extends Error { code: SignInCodeErrorCode }` and `toSignInHttpsError(e: unknown): unknown` (unauthenticated→`unauthenticated`, anonymous→`permission-denied`, bad-request→`invalid-argument`, code-*→`failed-precondition`; message = the code).
  - `export const SIGN_IN_CODE_TTL_MS = 10 * 60 * 1000`; `export const MAX_OPEN_CODES = 5`
  - `createSignInCode(db: Firestore, caller: Caller | null, now?: number): Promise<{ code: string; expiresAt: number }>`
  - `redeemSignInCode(db: Firestore, data: unknown, mintToken: (uid: string) => Promise<string>, now?: number): Promise<{ token: string }>`
  - `hashCode(code: string): string` (hex sha256)
  - Callables `createSignInCode`, `redeemSignInCode` in `index.ts`; redeem passes `(uid) => getAuth().createCustomToken(uid)`.
  - Doc shape `signInCodes/{hash}`: `{ uid: string, createdAt: Timestamp, expiresAt: Timestamp, used: boolean }`.

- [ ] **Step 1: Unit tests (no db) in `functions/src/signInCodes.test.ts`** — using the `noDb` proxy pattern from `members.test.ts`:
  - `createSignInCode(noDb, null)` rejects `unauthenticated`; with `{uid:"g1",anonymous:true}` rejects `anonymous`.
  - `redeemSignInCode(noDb, x, mint)` rejects `bad-request` for `x` in `undefined`, `{}`, `{code: ""}`, `{code: 5}`, `{code: "a".repeat(200)}`, `{code: "has space"}` (valid code: `/^[A-Za-z0-9_-]{16,128}$/`).
  - `hashCode("abc")` equals `"ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"`.
  - `toSignInHttpsError(new SignInCodeError("code-used"))` is an HttpsError with code `failed-precondition`, message `code-used`.
- [ ] **Step 2:** `cd functions && npm test` → the new tests FAIL (module missing).
- [ ] **Step 3: Implement `functions/src/signInCodes.ts`.** Create: validate caller, generate code with `randomBytes(32).toString("base64url")`, in one batch delete the caller's expired codes and, if open codes ≥ `MAX_OPEN_CODES`, delete the oldest ones so at most 4 remain, then write the new doc. Redeem: validate, `runTransaction`: get doc by hash; missing→`code-invalid`, used→`code-used`, `expiresAt <= now`→`code-expired`; set `used: true`; after commit, `mintToken(uid)`.
- [ ] **Step 4:** `cd functions && npm test` → PASS. `npm run build` → no errors.
- [ ] **Step 5: Emulator tests in `functions/test/signInCodes.emulator.test.ts`** (pattern from `members.emulator.test.ts`, fake `mintToken = async (uid) => "tok-" + uid`):
  - create then redeem → `{ token: "tok-u1" }`; the stored doc id is `hashCode(code)` and no field equals the raw code.
  - redeem twice → second rejects `code-used`.
  - `Promise.allSettled` of two concurrent redeems → exactly one fulfilled, one `code-used`.
  - redeem with `now = created + SIGN_IN_CODE_TTL_MS` → `code-expired`.
  - redeem an unknown well-formed code → `code-invalid`.
  - 6 creates for one uid → at most `MAX_OPEN_CODES` docs for that uid.
- [ ] **Step 6:** `cd functions && npm run test:emulator` → PASS.
- [ ] **Step 7: Wire `index.ts`.** Two `onCall({ region: "us-central1", enforceAppCheck: true }, …)` wrappers mapping `callerOf(req)` and `toSignInHttpsError`. `npm run build` passes.
- [ ] **Step 8: Rules test** in `web/test/firestore.rules.test.ts`: an authed user (`u1`) cannot `get` or `set` `signInCodes/x`. Run `cd web && npm run test:rules` → PASS.
- [ ] **Step 9: Commit** `feat(P54): sign-in code callables`.

### Task 2: Phone redeems `#signin=` before routing

**Files:**
- Create: `web/src/auth/signInCode.ts`, `web/src/auth/signInCode.test.ts`
- Modify: `web/src/auth/AuthProvider.tsx`, `web/src/auth/SignIn.tsx`
- Test: `web/src/auth/AuthProvider.test.tsx` (create)

**Interfaces:**
- Consumes: callable `redeemSignInCode` → `{ token: string }` (Task 1).
- Produces:
  - `readSignInCode(hash: string): string | null` — `URLSearchParams(hash.replace(/^#/, "")).get("signin")`, empty → null.
  - `stripSignInCode(loc: { pathname: string; search: string; hash: string }): string` — URL without the `signin` param (keeps other fragment params; drops `#` when empty).
  - `SIGN_IN_CODE_TEXT: Record<"code-invalid" | "code-used" | "code-expired" | "offline" | "other", string>` with:
    - code-invalid: "This sign-in code isn't valid. Show the pairing QR on your hub again."
    - code-used: "This sign-in code was already used. Show the pairing QR on your hub again."
    - code-expired: "This sign-in code has expired. Show the pairing QR on your hub again."
    - offline: "No network connection. Check it and scan the QR again."
    - other: "Couldn't sign in with the code. Show the pairing QR on your hub again."
  - `signInCodeErrorKey(e: unknown): keyof typeof SIGN_IN_CODE_TEXT` (HttpsError message `code-*` → that key; `functions/unavailable` or network → offline; else other).
  - `redeemFromUrl(deps: { hash: string; redeem: (code: string) => Promise<{ token: string }>; signIn: (token: string) => Promise<unknown>; replaceUrl: (url: string) => void; url: string }): Promise<string | null>` — returns null when there is no code or on success, else the error text; always calls `replaceUrl(stripped)` when a code was present.
  - `AuthState` gains `codeError: string | null`; `AuthProvider` accepts optional `redeem?: typeof redeemFromUrl deps` for tests.

- [ ] **Step 1: Tests in `signInCode.test.ts`:** `readSignInCode("#signin=abc")==="abc"`, `("")`/`("#signin=")`/`("#x=1")` → null; `stripSignInCode({pathname:"/node",search:"?hid=h",hash:"#signin=abc"})==="/node?hid=h"`, with `"#a=1&signin=abc"` → `"/node?hid=h#a=1"`; `redeemFromUrl` success → null, `signIn` called with the token, `replaceUrl` called once with stripped URL; redeem rejecting `{code:"functions/failed-precondition", message:"code-used"}` → `SIGN_IN_CODE_TEXT["code-used"]`, `signIn` not called, `replaceUrl` called; no code → `redeem` not called, `replaceUrl` not called.
- [ ] **Step 2:** `cd web && npx vitest run src/auth/signInCode.test.ts` → FAIL.
- [ ] **Step 3: Implement `signInCode.ts`** (production `redeem` uses `httpsCallable(functions, "redeemSignInCode")`, `signIn` uses `signInWithCustomToken(auth, token)`).
- [ ] **Step 4:** tests PASS.
- [ ] **Step 5: AuthProvider test** (`AuthProvider.test.tsx`, injected deps, no Firebase listener): with a code, `loading` stays true until redeem settles; on failure `codeError` is the text and `loading` becomes false after the auth listener reports. Without a code, behaviour unchanged.
- [ ] **Step 6: Implement:** `AuthProvider` runs `redeemFromUrl` once on mount, holds `loading: true` until it settles AND `onAuthStateChanged` has fired after it; exposes `codeError`. `SignIn` shows `codeError` in the existing `role="alert"` banner when no local error.
- [ ] **Step 7:** `cd web && npm test` → PASS.
- [ ] **Step 8: Commit** `feat(P54): phone signs in from a hub sign-in code`.

### Task 3: Hub puts a sign-in code in the pairing QR

**Files:**
- Create: `web/src/ui/hub/useSignInCode.ts`, `web/src/ui/hub/useSignInCode.test.tsx`
- Modify: `web/src/ui/hub/PairPhoneQr.tsx`, `web/src/ui/hub/AddSourcePanel.tsx`, `web/src/ui/hub/SourceTile.tsx`, `web/src/ui/hub/AddSourcePanel.test.tsx`

**Interfaces:**
- Consumes: callable `createSignInCode` → `{ code: string; expiresAt: number }`.
- Produces:
  - `withSignInCode(url: string, code: string | null): string` — `url + "#signin=" + code` when code, else url.
  - `useSignInCode(active: boolean, mint?: () => Promise<{ code: string; expiresAt: number }>): string | null` — mints when `active` turns true; schedules a re-mint 30 s before `expiresAt`; on failure returns null (and retries no more than once per 60 s); clears on inactive/unmount.
  - `PairPhoneQr` gains optional `mintCode` prop (tests inject); it calls `useSignInCode(true, mintCode)` and renders `withSignInCode(url, code)` as QR text, link and copy text, plus the line "Scanning this signs the phone in to your account." when a code is present.

- [ ] **Step 1: Tests:** `withSignInCode("https://x/node?hid=h&source=s","c1")==="https://x/node?hid=h&source=s#signin=c1"`, null → unchanged. Hook with fake timers: mints once on activate; re-mints at `expiresAt - 30_000`; failing mint → null and the plain URL is rendered. `AddSourcePanel.test.tsx`: QR text passed to `toDataUrl` ends with `#signin=c1` when `mintCode` resolves `{code:"c1",…}`; with a rejecting `mintCode`, `toDataUrl` receives the plain URL.
- [ ] **Step 2:** run them → FAIL.
- [ ] **Step 3: Implement** the hook, `withSignInCode`, `PairPhoneQr` changes; thread `mintCode` through `AddSourcePanel`/`SourceTile` props only where their tests need it.
- [ ] **Step 4:** `cd web && npm test` → PASS.
- [ ] **Step 5: Commit** `feat(P54): hub pairing QR carries a one-time sign-in code`.

### Task 4: Fallback hint, and remove the spike

**Files:**
- Create: `web/src/auth/SignInHint.tsx`, `web/src/auth/SignInHint.test.tsx`
- Modify: `web/src/auth/google.ts` (remove spike), `web/src/auth/SignIn.tsx`, `web/src/ui/household/JoinScreen.tsx`

**Interfaces:**
- Produces:
  - `export const POPUP_HINT_MS = 20_000`
  - `isPopupGiveUp(e: unknown): boolean` — code `auth/popup-closed-by-user` or `auth/cancelled-popup-request`.
  - `useSignInHint(): { hint: boolean; watch: <T>(p: Promise<T>) => Promise<T> }` — `watch` sets `hint` after `POPUP_HINT_MS` if `p` is unsettled, or when `p` rejects with `isPopupGiveUp`; success clears it.
  - `<SignInHint url={string} />` — text "Is this phone's Chrome signed in to another Google account? Scan the pairing QR on your hub to sign in, or open this page in an Incognito tab." and a Copy link button (same clipboard fallback as `PairPhoneQr`).

- [ ] **Step 1: Tests:** with fake timers, `watch(never)` → `hint` false at 19 999 ms, true at 20 000 ms; `watch(reject({code:"auth/popup-closed-by-user"}))` → true; reject with `auth/network-request-failed` → false; resolve → false. `SignIn` test: clicking Google with a never-settling `signInGoogle`, after 20 s the hint text is visible.
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3: Implement**; use in `SignIn` and `JoinScreen` around their Google sign-in calls, rendering `<SignInHint url={location.href} />` when `hint`. Restore `google.ts` to popup-only (delete `spikeRedirect`, `spikeRedirectOutcome`) and remove the spike `useEffect` from `SignIn`.
- [ ] **Step 4:** `cd web && npm test && npm run build` → PASS; `grep -rn spike web/src/auth` → nothing.
- [ ] **Step 5: Commit** `feat(P54): sign-in hint when the Google popup fails; drop redirect spike`.

### Task 5: IAM, deploy, live check on the Galaxy

- [ ] **Step 1:** Find the functions' runtime service account (`gcloud functions describe redeemSignInCode --gen2 --region us-central1 --project hearthguard-2026` after a first deploy, `serviceConfig.serviceAccountEmail`). In the GCP console via Chrome (Browser 1 lab profile): enable "IAM Service Account Credentials API"; grant that account `Service Account Token Creator` on itself. Confirm with the owner before granting.
- [ ] **Step 2:** Deploy: `npx -y firebase-tools@latest deploy --only functions:createSignInCode,functions:redeemSignInCode,hosting --project hearthguard-2026` (ask the owner first). Expected: "Deploy complete!".
- [ ] **Step 3:** Live: hub on the laptop opens Add source → phone pairing; on the Galaxy (normal tab, signed out of Hearthguard, Chrome on another account) open the QR link via `adb shell am start … VIEW -d '<link>'`; expected: phone lands on the node screen signed in and the hub tile goes live. Screenshot both.
- [ ] **Step 4:** Update `docs/firebase.md` (callables + IAM grant) and the P54 index row `touches` (`web/src/auth, web/src/ui/hub, functions/, hosted:firebase`). Commit `docs(P54): sign-in code deploy notes`.
