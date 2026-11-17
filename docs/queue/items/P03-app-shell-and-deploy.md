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
