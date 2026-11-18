# P21 — Sign-in return and shell polish

Status lives in the index (`../README.md`), not here.

## Why

Found in P03's final review. A phone that opens a camera-node link (P11's QR join) while signed out lands on the mode picker after sign-in instead of the page it was sent to. The shell also drops a failed sign-out silently, shows raw Firebase error text with no way to retry, and some sign-in paths have no tests. Small, but judges see this shell first.

## Sources

- `docs/queue/items/P03-app-shell-and-deploy.md` Log (2026-11-18: deferred minors)
- `docs/queue/knowledge-log.md` entry "2026-11-18: P03 app shell and deploy done"
- `docs/superpowers/specs/2026-11-17-p03-app-shell-design.md` (Routes, Household)
- `web/src/auth/SignIn.tsx`, `web/src/auth/RequireAuth.tsx`, `web/src/ui/shell/Layout.tsx`, `web/src/household/useHousehold.ts`, `web/src/App.test.tsx`

## Decided

- Return-to keeps path and query (the QR link carries pairing data in the query).
- Only same-app paths are honoured as return targets (no open redirect).

## Open question

How does the return target travel (router location state vs. a query parameter that survives the Google popup)? What plain-language text does each household error get, and does Retry re-run `ensureHousehold` in place?

## Done when

- Signed out, opening `/node?x=1` and signing in (Google or guest) lands on `/node?x=1`; an external or malformed return target falls back to `/`.
- A failed sign-out shows a message and leaves the user signed in.
- Household errors show plain words (App Check / permission vs offline vs other) and a Retry button that recovers without a page reload.
- Component tests cover popup-blocked, guest sign-in, storage-blocked mode picker, return-to, sign-out failure and Retry; `npm --prefix web test` passes.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

### 2026-11-18: done

- **Spec:** `docs/superpowers/specs/2026-11-18-p21-sign-in-return-design.md`. **Plan:** `docs/superpowers/plans/2026-11-18-p21-sign-in-return.md`. Session `3b489d7f-d54f-4de0-80c2-71f20b2b9e9c` (not dispatched).
- **Changed:**
  - `auth/returnTo.ts` adds `safeReturnTo` and `signInPath`. `RequireAuth` sends signed-out visitors to `/signin?next=<path+query>`, and `SignIn` returns there for Google and guest sign-in.
  - Return targets are same-app only. `//`, backslashes, schemes, control characters, malformed encoding and `/signin` all fall back to `/`.
  - `household/errors.ts` sorts household errors into denied, offline and other, each with its own plain text. The header shows that text with a Retry button.
  - `retryHousehold()` re-runs every mounted `useHousehold`. Coming back online also runs it.
  - The hub and both debug screens now show the plain text too, through `household/HouseholdError.tsx`.
  - A failed sign-out shows "Couldn't sign out. Check your connection and try again." and the user stays signed in.
- **Tests:**
  - `npm --prefix web test`: 60 files, 520 tests passed. `npm --prefix web run build` passes.
  - New tests: popup blocked, guest return to `/alerts/h1/e1`, Google return to `/node?x=1`, external target falls back to `/`, storage-blocked mode picker, sign-out failure then a clean retry, Retry in the header, and retry in place in the hook (including several screens at once and the reconnect retry).
- **Final review (fresh reviewer, Opus):**
  - All 3 Important findings fixed with tests that failed first: a tab or newline in `next` blanked the page; the offline message promised a retry nothing performed; the hub showed raw text.
  - **Deferred minors:**
    - After sign-out, `next` carries the previous page over to the next person on a shared device.
    - Retry also reloads screens that were already fine.
    - The sign-out error sits inline in the header row (styling for P15).
  - **Rulings:**
    - A single module-level `retryHousehold()` replaces the per-hook `retry()`, so every screen recovers.
    - Retry also shows for "denied" errors.
    - Return-to drops `#hash`, since the spec covers path and query only.
