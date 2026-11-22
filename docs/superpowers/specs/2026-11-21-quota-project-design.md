# Sprint 2 quota project as a temporary test lab — design

Date: 2026-11-21. Size: small change. Approved approach: A (owner, 2026-11-21: "go ahead with your recommendations").

## Intent

Devpost gave the owner a #BuildHybridAI 2026 Sprint 2 Google account (the Sprint 2 lab account; the password lives only in the owner's email, never in the repo). It carries a Google Cloud project, `fbailogic26vrt-3058`, with free quota. The account lasts about 4 days (arrived 2026-11-20, so it ends about **2026-11-24**), and the project is then deleted.

The owner's goal is "whatever is needed to win". The limit that hurts quality today is cost: every cloud Gemini call is paid from a $5 prepay, and P06 prompt tuning is capped at $1.50, which leaves several rules at "n too small". The quota project removes that limit for four days.

## Goals

- A second Firebase environment on `fbailogic26vrt-3058` where the web app and the cloud-verifier harness (`tools/harness`) make unlimited real AI Logic calls.
- Use it for large harness runs (every rule, repeats, model comparisons) and for repeated cloud rehearsals of "Try the demo" and the fire flow.
- Project knowledge (docs, knowledge log, agent memory) records the project, its expiry, and how to switch.

## Non-goals and anti-goals

- **Anti-goal:** the judged app moving off `hearthguard-2026`. Judges use `hearthguard-2026.web.app` until 2026-12-16; nothing judged may depend on the quota project.
- Not moving Functions, push (FCM), the TURN relay or Storage lifecycle settings. Those cost nothing per Gemini call and stay on `hearthguard-2026`.
- No credentials in the repo, the docs or memory. Only the account name and expiry.

## Approaches

- **A. Temporary second environment (picked).** Add Firebase to the quota project, deploy a copy, and add a build-time switch. When the account ends, nothing breaks.
- B. Gemini calls only: point the harness at the quota project with no deployed copy. Cheaper but no cloud rehearsal, and the owner asked for a deploy.
- C. Move everything and move back. Rebuilds TURN, push, App Check and sign-in twice in 4 days for no gain.

## Design

1. **Console (agent, in the `BuildHybridAI-2026` Chrome profile):** add Firebase to `fbailogic26vrt-3058`; register a web app; enable AI Logic (Gemini Developer API); Auth with Anonymous and Google; Firestore and the default Storage bucket in `us-central1`; a reCAPTCHA Enterprise key for `localhost` and the quota hosting domains; App Check registration, enforced for AI Logic and Firestore as on the main project; a dev debug token.
2. **CLI (owner, one interactive step):** `firebase login:add` with the quota account, so this machine can deploy with `--account "$QUOTA_ACCOUNT"` while the owner's account stays the default.
3. **Repo:**
   - `.firebaserc` alias `quota` → `fbailogic26vrt-3058`.
   - `web/src/firebase/config.ts` holds both public configs (web config and reCAPTCHA site key) and picks one with `VITE_FIREBASE_ENV` (`quota` or unset = main). A Vite mode `quota` (`web/.env.quota`, public values only) makes `npm --prefix web run build -- --mode quota` and the harness use it.
   - The harness skips its $1.50 budget gate in the quota environment, and shows that it is on the quota project.
   - Deploy to quota: `hosting,firestore,storage` and the Remote Config template, never `functions`.
4. **Knowledge:** a "Quota project (temporary)" section in `docs/firebase.md`; a dated `knowledge-log.md` entry; the queue README cost line updated; one agent memory with the expiry.
5. **Sprint 3:** Sprint 3 requests close 2026-11-25 10:00 PT, and its account would arrive about 2026-11-27, in time for the demo recording. The owner should request it; the switch makes reuse one config edit.

## Verification

- The quota hosting URL loads; "Continue as guest" reaches "Household ready".
- A harness run in the quota environment returns real verdicts with App Check enforced; a dummy debug token gets 403.
- `bash tools/check-secrets.sh --staged` is clean; `hearthguard-2026.web.app` is unchanged (HTTP 200, same bundle).

## Left to the builder

The exact env file and mode names, how the harness shows which project it uses, and the order of console steps.
