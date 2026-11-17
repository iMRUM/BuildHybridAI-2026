# P01: Firebase project setup (short design)

Queue item: `docs/queue/items/P01-firebase-project-setup.md`. Parent design: `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §3, §5.6, §7.

## Session instructions (carry into the plan)

- You are already in this item's isolated worktree (`.worktrees/P01`). Do not create another worktree (skip `superpowers:using-git-worktrees`).
- When you reach `superpowers:finishing-a-development-branch`, run `/pick done P01` first. It closes the item and then finishes the branch.
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute <spec path>` in place of `superpowers:writing-plans`.

## Intent

Create the one shared Firebase project that every other item builds on, and prove the riskiest link early: a real cloud AI Logic call with App Check enforced. Billing and App Check need console steps from the owner, so they happen on day 1.

## Goals / non-goals / anti-goals

- **Goals:** meet the item's *Done when* (Blaze plus a budget alert; AI Logic call passes with App Check enforced and a debug token; Google and Anonymous sign-in; Firestore, Storage, Remote Config, Hosting and FCM ready; `firebase.json` and `.firebaserc` in the repo; web config documented).
- **Non-goals:** the app shell and deploys (P03), real security rules (P05), functions code (P10, P13), Nano (P02).
- **Anti-goals:** any secret, debug token or personal email committed (the repo will be public); a location chosen that later costs money or cannot be changed.

## Approaches

- **A. CLI first, short console checklist for the owner (chosen).** The agent does everything the Firebase CLI or MCP can. The owner does only what needs billing or a console. *Picked: it does the most automatically for no install cost, and `firebase.json` records the setup.*
- B. A, plus installing `gcloud` so the agent can also link billing, create the budget and create the reCAPTCHA key. Rejected: it adds an install and a login to save about 3 clicks.
- C. All in the console. Rejected: slower, and the repo would not record the setup.

## Decided

- **Region:** `us-central1` for Firestore, Storage and (later) Functions. *Owner: "go with the cheaper".* Storage's no-cost tier is in US regions only.
- **Project id:** `hearthguard-2026`, display name "Hearthguard". If the id is taken, use the closest free variant and record it.
- **Config location:** repo root (`firebase.json`, `.firebaserc`), matching the index's `firestore.rules` at the root.
- **Agent does (CLI / MCP, `npx -y firebase-tools@latest`):**
  1. Create the project and register one Web app.
  2. `init ailogic` (Gemini Developer API).
  3. Firestore (`us-central1`, starting deny-all rules), Storage (deny-all rules), Hosting (public dir placeholder; P03 replaces it), Remote Config (template file), emulators config.
  4. Anonymous sign-in through `firebase.json` `auth.providers` and `deploy --only auth`.
  5. A scratch page in `spikes/p01-ailogic-check/` (Vite, plain TS). It runs App Check (reCAPTCHA Enterprise provider, debug token in dev) and makes one `generateContent` text call to a current Gemini cloud model (check the AI Logic models doc; no 1.x or 2.x models), with `useLimitedUseAppCheckTokens: true`. The page shows the result or the error.
  6. `docs/firebase.md`: project id, region, the web config (public by design), the reCAPTCHA site key (public), which console steps were done and when, and how to get and set a local debug token.
- **Owner does (console checklist the agent writes and walks through):**
  1. Upgrade to Blaze and link billing.
  2. Budget alert in Cloud Billing. *Agent's suggestion: $10/month, alerts at 50/90/100%.*
  3. Turn on Google sign-in (console, so the support email stays out of `firebase.json`).
  4. Create a reCAPTCHA Enterprise key for `localhost` and `hearthguard-2026.web.app` / `.firebaseapp.com`, register the Web app in App Check with it, and enforce App Check for Firebase AI Logic.
  5. Register the debug token that the scratch page prints.
  6. Cloud Messaging → Web Push certificates → generate the key pair (the public VAPID key goes in `docs/firebase.md`).
- **Secrets:** the debug token lives only in `spikes/p01-ailogic-check/.env.local` (`VITE_APPCHECK_DEBUG_TOKEN`), which is gitignored. `.gitignore` covers `.env*.local`, `*-debug.log` and `.firebase/`. Before committing, grep the diff for a UUID-shaped token or an email.
- **Verification:** the scratch page, run locally, returns model text with App Check enforced. As a negative check, the same call without a valid debug token fails with an App Check error. `firebase projects:list` and `apps:list` show the project; the console checklist items are confirmed by the owner, with what was seen recorded in `docs/firebase.md`.

## Left to the builder

- The exact current model name; scratch page styling; the Remote Config template contents (an empty template, or one `cloud_model_name` parameter); the order of CLI steps.
- App Check enforcement for Firestore and Storage is left off for now (later items decide); only AI Logic is enforced.
