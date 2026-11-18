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
