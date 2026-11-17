# P01 Firebase Project Setup Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Firebase project `hearthguard-2026` on Blaze, with services initialised from the repo root, and a scratch page that proves a cloud AI Logic call works with App Check enforced.

**Architecture:** The agent uses the Firebase CLI (`npx -y firebase-tools@latest`) and MCP for everything they can do. The owner does the console-only steps from a checklist at fixed points. Config lives at the repo root. The scratch page is a throwaway Vite TS app in `spikes/p01-ailogic-check/`.

**Tech Stack:** Firebase CLI 15.x, Firebase JS SDK (modular: `firebase/app`, `firebase/app-check`, `firebase/ai`), Vite, TypeScript, Vitest.

**Spec:** `docs/superpowers/specs/2026-11-17-p01-firebase-setup-design.md`

## Session instructions

- You are already in this item's isolated worktree (`.worktrees/P01`). Do not create another worktree (skip `superpowers:using-git-worktrees`).
- When you reach `superpowers:finishing-a-development-branch`, run `/pick done P01` first.

## Global Constraints

- Project id `hearthguard-2026`, display name "Hearthguard"; use the closest free variant if taken, and record it.
- Location `us-central1` for Firestore and Storage.
- AI Logic backend: Gemini Developer API. Model: a current Gemini 3+ cloud model per the AI Logic models doc (never 1.x or 2.x).
- No secrets, debug tokens or personal emails committed. The web config, reCAPTCHA site key and VAPID public key are public and may be committed.
- The debug token lives only in `spikes/p01-ailogic-check/.env.local` as `VITE_APPCHECK_DEBUG_TOKEN`.
- Google sign-in is enabled in the console, not in `firebase.json`.
- App Check is enforced for AI Logic only.

## Review Focus

1. A debug token or email slipping into a commit: `tools/check-secrets.sh` must flag both (tested in Task 1).
2. The model call fails because App Check is not ready: the scratch page must show the error message, not hang or show a blank page (tested in Task 3, `formatResult`).
3. Fresh browser profile with no token in `.env`: the page falls back to `true` (auto-generate) and prints the token so it can be registered (Task 3 manual check).
4. A Storage init attempted before Blaze is linked: Task 2 starts only after owner checkpoint A is confirmed.
5. The emulator config conflicts with ports P03 will use: use the default emulator ports, recorded in `firebase.json`.

---

### Task 1: Project, web app, repo config, secret guard

**Files:**
- Create: `.firebaserc`, `firebase.json` (`{}` to start), `.gitignore`, `tools/check-secrets.sh`, `tools/check-secrets.test.sh`

**Interfaces:**
- Produces: `tools/check-secrets.sh [--staged | <file>...]`, which exits 1 and prints the matching lines when it finds a UUID (`[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}`, case-insensitive) or an email address; otherwise it exits 0. An allow-list skips `*.lock`, `package-lock.json` and `noreply@anthropic.com`.

- [ ] Step 1: Write `tools/check-secrets.test.sh`: a temp file with a UUID makes the script exit 1; one with `someone@example.org` makes it exit 1; one with only `apiKey: "AIza..."` makes it exit 0.
- [ ] Step 2: Run `bash tools/check-secrets.test.sh`: FAIL (script missing).
- [ ] Step 3: Implement `tools/check-secrets.sh` (grep -E -i; `--staged` reads `git diff --cached -U0` added lines).
- [ ] Step 4: Run `bash tools/check-secrets.test.sh`: PASS.
- [ ] Step 5: `.gitignore`: `node_modules/`, `.env*.local`, `*-debug.log`, `.firebase/`, `dist/`.
- [ ] Step 6: `npx -y firebase-tools@latest projects:create hearthguard-2026 --display-name "Hearthguard"`, then `apps:create WEB "Hearthguard Web"`. Write `.firebaserc` with `{"projects":{"default":"<id>"}}`.
- [ ] Step 7: Verify that `projects:list` shows the id and `apps:list` shows one WEB app.
- [ ] Step 8: `tools/check-secrets.sh --staged`, then commit.

### Owner checkpoint A (blocks Task 2)

Send the owner: (1) upgrade to Blaze; (2) budget $10/month with alerts at 50/90/100%; (3) Authentication → Get started → enable Google (support email chosen there). Wait for "done".

### Task 2: Services from the repo root

**Files:**
- Modify: `firebase.json`
- Create: `firestore.rules`, `firestore.indexes.json`, `storage.rules`, `remoteconfig.template.json`, `hosting/index.html` (placeholder, P03 replaces it)

**Interfaces:**
- Produces: `firebase.json` keys `firestore`, `storage`, `hosting` (public `hosting`), `remoteconfig`, `auth.providers.anonymous: true`, `emulators` (auth, firestore, storage, hosting, ui; default ports).

- [ ] Step 1: `init ailogic` (non-interactive where possible); verify that it reports the Gemini Developer API enabled.
- [ ] Step 2: Create the Firestore database in `us-central1` (MCP/CLI `firestore:databases:create "(default)" --location us-central1` if `init` won't take a location); rules `allow read, write: if false;`.
- [ ] Step 3: Storage default bucket in `us-central1`; rules deny-all.
- [ ] Step 4: Remote Config template with parameter `cloud_model_name` = the chosen model.
- [ ] Step 5: Add `auth.providers.anonymous: true`; `deploy --only auth,firestore,storage,remoteconfig,hosting`.
- [ ] Step 6: Verify that the deploy succeeded, `https://<id>.web.app` serves the placeholder, and `emulators:exec --only firestore,auth "echo ok"` prints ok.
- [ ] Step 7: `tools/check-secrets.sh --staged`, then commit.

### Task 3: Scratch page: App Check plus a cloud call

**Files:**
- Create: `spikes/p01-ailogic-check/{package.json,index.html,vite.config.ts,tsconfig.json,src/main.ts,src/firebase.ts,src/format.ts,src/format.test.ts,.env.example}`

**Interfaces:**
- Produces: `formatResult(r: {ok: true; text: string} | {ok: false; error: unknown}): string` in `src/format.ts`.
- `src/firebase.ts` reads `VITE_RECAPTCHA_SITE_KEY` and `VITE_APPCHECK_DEBUG_TOKEN` (fallback `true` in dev), and initialises App Check (`ReCaptchaEnterpriseProvider`, `isTokenAutoRefreshEnabled: true`) and then `getAI(app, {backend: new GoogleAIBackend(), useLimitedUseAppCheckTokens: true})`.

- [ ] Step 1: Tests in `format.test.ts`: `formatResult({ok:true,text:"hi"})` returns `"OK: hi"`; with an `Error` whose message includes `"App Check"`, the result starts with `"APP CHECK FAILED:"`; any other error returns `"ERROR: <message>"`; a non-Error value returns `"ERROR: <String(value)>"`.
- [ ] Step 2: `npm test` FAILS.
- [ ] Step 3: Implement `formatResult`; `main.ts` has a button that calls `generateContent("Reply with the single word: ready")` and writes `formatResult` into `#out`.
- [ ] Step 4: `npm test` PASSES; `npm run build` succeeds.
- [ ] Step 5: `.env.example` lists both vars, empty. Run check-secrets and commit.

### Owner checkpoint B

Send the owner: (4) create a reCAPTCHA Enterprise key (domains `localhost`, `<id>.web.app`, `<id>.firebaseapp.com`), register the Web app in App Check with it, enforce App Check for Firebase AI Logic; (5) register the debug token that the page prints (or that the agent generated) in App Check → Manage debug tokens; (6) Cloud Messaging → Web Push certificates → Generate key pair. Ask for the site key and the VAPID public key, both public.

### Task 4: Live verification and docs

**Files:**
- Create: `spikes/p01-ailogic-check/.env.local` (gitignored), `docs/firebase.md`

- [ ] Step 1: Put the site key and debug token in `.env.local`; `npm run dev`; open it in Chrome and click the button. Expect `OK: ready` (or similar text).
- [ ] Step 2: Negative check: run with `VITE_APPCHECK_DEBUG_TOKEN` set to an unregistered UUID in a fresh profile or tab. Expect `APP CHECK FAILED:` or a 403 error.
- [ ] Step 3: `docs/firebase.md`: project id, region, web config, site key, VAPID key, owner steps with dates, the debug-token how-to, and both verification outputs.
- [ ] Step 4: `git status` must not show `.env.local`; run check-secrets on all tracked files; commit.
