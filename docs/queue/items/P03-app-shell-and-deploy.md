# P03 — App shell and deploy

Status lives in the index (`../README.md`), not here.

## Why

A deployed skeleton that every feature item builds on: auth, App Check, modes, emulators.

## Sources

- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §5.5 (app modes)
- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §5.6 (Firebase services)
- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §2 item 5 (Try the demo / anonymous auth)
- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §3 (rules constraints)

## Decided

- Vite + React + TypeScript web app in `web/`, deployed on Firebase Hosting.
- Three modes after sign-in: hub, camera node, alerts.
- App Check initialized before any AI Logic call.
- Local development uses the Firebase emulators.

## Open question

Project structure and module boundaries (see the folders named in later items' touches); routing; the state approach; the test setup.

## Done when

- `web/` builds and deploys; the hosted URL loads.
- Google sign-in and anonymous sign-in both work on the hosted app.
- App Check is active, with requests verified in the console.
- Mode selection routes to three placeholder screens.
- The emulator suite runs locally; base `firestore.rules` deny by default, except for the signed-in user's own household.
- A test runner is configured, with one passing test in CI or locally.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

### 2026-11-18 — done

- **Spec:** `docs/superpowers/specs/2026-11-17-p03-app-shell-design.md`. **Plan:** `docs/superpowers/plans/2026-11-18-p03-app-shell.md` (executed inline; final whole-branch review by a fresh reviewer).
- **Changed:** `web/` Vite + React 19 + React Router 8 + TS app: App Check (reCAPTCHA Enterprise) initialised first in `web/src/firebase/app.ts`; Google + anonymous sign-in; mode picker → `/hub`, `/node`, `/alerts` placeholders; `ensureHousehold` creates `households/{uid}` on first sign-in (race-safe); `firestore.rules` default deny, own household read/create only, exact schema, no update/delete; hosting serves `web/dist` with SPA rewrite; old `hosting/` placeholder removed. Firestore App Check **enforced** (console).
- **Tests:** `npm --prefix web test` → 24 passed (4 files). `npm --prefix web run test:rules` → 14 passed (12 rules + 2 emulator integration). `npm --prefix web run build` OK.
- **Hosted verification:** `/`, `/node`, `/alerts` HTTP 200; guest and Google (owner) sign-in both reach "Household ready"; mode screens load and survive refresh; dev build with an unregistered App Check token gets 403 and "Household error: Missing or insufficient permissions". Console App Check: Firestore 94% verified / 6% unverified (the negative test), Enforced.
- **Rulings:** no `.env.example`/`.env.development` (permission deny rule; env vars documented in `docs/firebase.md`, emulators default in dev in code); `firestore-rules-author` subagent could not start (zero tools in this harness), rules authored inline per the rules-creation skill; manual emulator click-through replaced by an emulator integration test.
- **Review fixes:** concurrent first sign-in race (two tabs / StrictMode) and stale household on account switch, both RED→GREEN. Emulator test files now run serially (`--no-file-parallelism`): run in parallel, `clearFirestore` hit "Transaction lock timeout"; the concurrent test uses its own app instance (signing out and in on one instance mid-test made writes go out under the old user). 10/10 consecutive `test:rules` runs green.
- **Deferred minors:** sign-out failure unhandled; raw Firebase error text and no Retry in the header; no component tests for popup-blocked / guest button; sign-in from a `/node` deep link lands on `/` (P11's QR link will want return-to).
