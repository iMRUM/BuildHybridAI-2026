# P01 — Firebase project setup

Status lives in the index (`../README.md`), not here.

## Why

Every other item needs a Firebase project. Billing (Blaze), the App Check key, and the auth providers involve console steps by the owner and take time.

## Sources

- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §3 (constraints: cost, App Check)
- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §5.6 (Firebase services)
- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §7 (external dependencies)

## Decided

- Blaze plan with a budget alert; Gemini Developer API backend for AI Logic.
- Services: Auth (Google + Anonymous), Firestore, Storage, Functions, Hosting, Remote Config, FCM, App Check (reCAPTCHA Enterprise; debug token in dev).
- No secrets in the repo (Rules §6): web config only; debug tokens kept out of git.

## Open question

Which setup steps must the owner do in the console, and which can the CLI or MCP do? Which region and project id?

## Done when

- A Firebase project exists on Blaze with a budget alert set.
- AI Logic is enabled, and a test cloud call from a scratch page succeeds with App Check enforced, using a debug token.
- Google and Anonymous sign-in providers are enabled; Firestore, Storage, Remote Config, Hosting and FCM are initialized.
- `firebase/` (or repo root) holds `firebase.json` and `.firebaserc`; the web config is documented; no secrets are committed.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.
