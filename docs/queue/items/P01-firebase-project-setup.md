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

### 2026-11-17: done

- **Spec:** `docs/superpowers/specs/2026-11-17-p01-firebase-setup-design.md`. **Plan:** `docs/superpowers/plans/2026-11-17-p01-firebase-setup.md`. **Setup record:** `docs/firebase.md`.
- **What changed:** Firebase project `hearthguard-2026` (Blaze) with web app "Hearthguard Web"; AI Logic (Gemini Developer API, `gemini-3.8-flash`); Firestore and Storage in `us-central1` with deny-all rules; Google + Anonymous auth; Remote Config (`cloud_model_name`); Hosting placeholder at https://hearthguard-2026.web.app; emulators config; App Check (reCAPTCHA Enterprise) enforced for AI Logic (basic + replay); FCM Web Push key; budget "hearthguard" ₪30/month at 50/90/100%. `firebase.json`, `.firebaserc`, rules and template at the repo root. `tools/check-secrets.sh` (UUID/email scanner, `--staged` mode) guards commits. Scratch page `spikes/p01-ailogic-check/`.
- **Done when, with evidence:**
  - Blaze + budget alert: console Billing shows budget "hearthguard" scoped to project Hearthguard, ₪30, 50/90/100%.
  - AI Logic call with App Check enforced, debug token: scratch page printed `OK: ready`; an unregistered token printed `APP CHECK FAILED: ... HTTP status: 403`; console App Check → APIs: Firebase AI Logic "Basic - Enforced", "Replay - Enforced".
  - Google + Anonymous enabled (console Sign-in providers); Firestore, Storage, Remote Config, Hosting deployed (`firebase deploy` "Deploy complete!", web.app HTTP 200); FCM key pair generated; `emulators:exec` printed `EMULATORS_OK`.
  - `firebase.json` + `.firebaserc` at repo root; web config documented in `docs/firebase.md`; `check-secrets.sh` over all tracked files exit 0.
- **Tests:** `bash tools/check-secrets.test.sh` → 11/11 ok; `npm --prefix spikes/p01-ailogic-check test` → 6 passed (6).
- **Review:** fresh whole-branch review (opus): 0 critical, 6 important (5 fixed with tests or verified edits in be1f3e4; 1 left to the owner: personal email as git author), 11 minor deferred (listed in the knowledge log).
- **Surprises:** (1) `init ailogic` via CLI worked but the first calls returned `403 USER_PROJECT_DENIED` for ~20 minutes (permission propagation). (2) On Blaze the Gemini API is paid tier and this billing account is Prepay: `429 prepayment credits are depleted` until the owner imported the project into AI Studio and bought $5 of credits. (3) The agent created a duplicate budget after checking a closed billing account; deleted the same day.
