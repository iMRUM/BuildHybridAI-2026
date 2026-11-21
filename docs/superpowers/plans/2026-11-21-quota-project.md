# Quota project test lab Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the Sprint 2 quota project `fbailogic26vrt-3058` a second, temporary Firebase environment that the web app and the cloud-verifier harness can target, deploy a copy there, and record it in project knowledge.

**Architecture:** Vite's `--mode quota` selects the quota project's public config in `web/src/firebase/config.ts`. Everything else (`app.ts`, the harness) keeps importing from there. A separate `firebase.quota.json` deploys hosting, Firestore, Storage and Remote Config only, building with `--mode quota`.

**Tech Stack:** Vite + React + TypeScript, Firebase JS SDK 13, firebase-tools, Vitest.

**Spec:** `docs/superpowers/specs/2026-11-21-quota-project-design.md`

## Global Constraints

- The judged app stays on `hearthguard-2026`. Never deploy to it in this plan, and never change its default behaviour (no `--mode`, or any mode other than `quota`, means the main project).
- No credentials in the repo, docs or memory: only the account name the Sprint 2 lab account and the expiry (about 2026-11-24). App Check debug tokens go only in gitignored `web/.env.quota.local` (already ignored by `.env.*`).
- Never deploy `functions` to the quota project. Every quota CLI command passes `--project quota --account "$QUOTA_ACCOUNT"`.
- The quota project lives in `us-central1`, the same as the main project.
- Run `bash tools/check-secrets.sh --staged` before each commit.
- Work on branch `quota-project` in the main checkout; merge to `master` at the end.

## Review Focus

- A plain `npm --prefix web run build` (no mode) must still produce the `hearthguard-2026` config. Task 2 tests `selectEnv("production")`.
- Quota dev mode must not silently talk to the emulators. Task 2 sets `usingEmulators` false for mode `quota`.
- Push on the quota copy: there is no VAPID key there, so `enablePush` and `refreshPush` must return `"unsupported"`, not throw. Task 2 tests this.
- Quota harness spend must not be added to P06's $1.50 total (`hearthguard.p06.spentUsd`). Task 3 tests the separate key.
- The phone node's `getIceServers` call fails on quota (no Functions). The existing P27 fallback to STUN handles it; Task 4 checks the node screen does not crash.

---

### Task 1: Add Firebase to the quota project (console, agent in Chrome)

Do these steps in the `BuildHybridAI-2026` Chrome profile (signed in as the quota account). Check the project picker shows `fbailogic26vrt-3058` before each step. Accept the Firebase terms when prompted. Leave Analytics and Gemini-in-Firebase assistance off.

**Produces:** the quota web config (apiKey, authDomain, projectId, storageBucket, messagingSenderId, appId) and a reCAPTCHA Enterprise site key, which Task 2 puts in `QUOTA` in `config.ts`.

- [ ] **Step 1:** Firebase console → create project → "Add Firebase to Google Cloud project" → `fbailogic26vrt-3058`. Note the plan (Spark or Blaze) and whether billing is attached.
- [ ] **Step 2:** Register the web app "Hearthguard Web (quota)". Record the config.
- [ ] **Step 3:** AI Logic → Get started → Gemini Developer API.
- [ ] **Step 4:** Authentication → enable Anonymous and Google. Authorized domains include `fbailogic26vrt-3058.web.app` and `fbailogic26vrt-3058.firebaseapp.com`.
- [ ] **Step 5:** Firestore `(default)` in `us-central1`, production mode. Storage default bucket in `us-central1`. If Storage needs Blaze and no billing is attached, skip it and log that.
- [ ] **Step 6:** Google Cloud console → reCAPTCHA Enterprise → create a website key for `localhost`, `fbailogic26vrt-3058.web.app`, `fbailogic26vrt-3058.firebaseapp.com`. Firebase App Check → register the web app with that key. Enforce for AI Logic and Cloud Firestore.
- [ ] **Step 7:** App Check → Manage debug tokens → add `quota-dev` and register a fresh UUID. Write it to `web/.env.quota.local` as `VITE_APPCHECK_DEBUG_TOKEN=<uuid>`. Never print it in chat.

Expected: the Firebase project overview opens for `fbailogic26vrt-3058`, and App Check → APIs shows AI Logic and Firestore "Enforced".

### Task 2: Environment switch in the web app

**Files:**
- Modify: `web/src/firebase/config.ts`
- Modify: `web/src/firebase/app.ts` (the `usingEmulators` line)
- Modify: `web/src/alerts/push.ts` (`enablePush`, `refreshPush`)
- Modify: `web/package.json` (scripts)
- Test: `web/src/firebase/config.test.ts`, `web/src/alerts/push.test.ts` (create, or add to it if it exists)

**Interfaces:**
- Produces:
  - `type FirebaseEnvName = "main" | "quota"`
  - `type FirebaseEnv = { name: FirebaseEnvName; firebaseConfig: FirebaseOptions; recaptchaSiteKey: string; vapidKey: string | null }`
  - `selectEnv(mode: string): FirebaseEnv` (`"quota"` → quota, anything else → main)
  - `ENV = selectEnv(import.meta.env.MODE)`
  - The existing exports `firebaseConfig`, `RECAPTCHA_SITE_KEY` and `VAPID_KEY` are kept and derived from `ENV`. `VAPID_KEY` becomes `string | null`.

- [ ] **Step 1: Write the failing tests** in `config.test.ts`:
  - `selectEnv("production")` and `selectEnv("development")` have `firebaseConfig.projectId === "hearthguard-2026"`, the current reCAPTCHA key and VAPID key.
  - `selectEnv("quota")` has `name === "quota"`, `projectId === "fbailogic26vrt-3058"`, `storageBucket` from Task 1, and `vapidKey === null`.
- [ ] **Step 2:** Run `npm --prefix web test -- src/firebase/config.test.ts`. Expected: FAIL (`selectEnv` is not exported).
- [ ] **Step 3:** Implement `selectEnv` and `ENV` in `config.ts` with the main values unchanged and the Task 1 values under quota. In `app.ts`: `usingEmulators = import.meta.env.DEV && ENV.name === "main" && import.meta.env.VITE_USE_EMULATORS !== "0"`.
- [ ] **Step 4: Push test:** with `VAPID_KEY` mocked to `null` (`vi.mock("../firebase/config", ...)`), `enablePush("h","u")` and `refreshPush("h","u")` resolve `"unsupported"`, and `getToken` is not called. Run it and expect a FAIL, then add `if (!VAPID_KEY) return "unsupported";` at the top of both functions. Run it and expect a PASS.
- [ ] **Step 5:** Add scripts to `web/package.json`: `"dev:quota": "vite --mode quota"`, `"build:quota": "tsc --noEmit && vite build --mode quota"`, `"harness:quota": "<the harness script> --mode quota"`.
- [ ] **Step 6:** Run `npm --prefix web test && npm --prefix web run build && npm --prefix web run build:quota`. Expected: all pass. `grep -l hearthguard-2026 web/dist/assets/*.js` matches after the plain build. After `build:quota`, the page shows the quota project. Check this by running `npm --prefix web run dev:quota`: the browser console shows App Check with no 403, and "Continue as guest" reaches "Household ready" against the real quota Firestore. That last part needs Task 4's rules deploy first, so finish it there.
- [ ] **Step 7:** Commit `feat(quota): select the Firebase project by Vite mode`.

### Task 3: Harness in quota mode

**Files:**
- Modify: `tools/harness/src/budget.ts`, `tools/harness/src/main.ts`
- Test: `tools/harness/src/budget.test.ts`

**Interfaces:**
- Consumes: `ENV` from Task 2 (`web/src/firebase/config`).
- Produces: `createBudget(storage, capUsd = P06_CAP_USD, key = P06_KEY)`, plus `QUOTA_KEY = "hearthguard.quota.spentUsd"`.

- [ ] **Step 1: Failing test:** `createBudget(store, Infinity, QUOTA_KEY)`: `canAfford(1000)` is true; after `add(0.5)`, `store.getItem("hearthguard.quota.spentUsd") === "0.5"` and `store.getItem("hearthguard.p06.spentUsd") === null`. Run `npm --prefix web run test:harness`. Expected: FAIL.
- [ ] **Step 2:** Add the `key` parameter. In `main.ts`: `const budget = ENV.name === "quota" ? createBudget(storage, Infinity, QUOTA_KEY) : createBudget(storage)`. The budget line reads `Quota project fbailogic26vrt-3058: no cap. Spent here: $x` in quota mode. Keep the existing text for main.
- [ ] **Step 3:** Run `npm --prefix web run test:harness`. Expected: PASS, and the existing budget tests are unchanged.
- [ ] **Step 4:** Commit `feat(quota): harness runs uncapped on the quota project`.

### Task 4: Deploy the copy to the quota project

**Files:**
- Modify: `.firebaserc` (alias `"quota": "fbailogic26vrt-3058"`)
- Create: `firebase.quota.json`: the same as `firebase.json` with `functions` and `emulators` removed, and the hosting predeploy `["npm --prefix web ci", "npm --prefix web run build:quota"]`.

- [ ] **Step 1 (owner):** The owner runs `! npx -y firebase-tools@latest login:add` and picks the quota account in the browser. Check: `npx -y firebase-tools@latest login:list` lists both accounts.
- [ ] **Step 2:** `npx -y firebase-tools@latest deploy --config firebase.quota.json --project quota --account "$QUOTA_ACCOUNT" --only hosting,firestore,storage,remoteconfig` (drop `storage` if Task 1 skipped it). Expected: "Deploy complete!".
- [ ] **Step 3: Verify:**
  - `curl -sI https://fbailogic26vrt-3058.web.app` returns 200.
  - `curl -sI https://hearthguard-2026.web.app` returns 200, and its bundle hash is unchanged from before the deploy (record it first).
  - In the BuildHybridAI-2026 profile, the quota URL → "Continue as guest" → "Household ready".
  - `/node` loads without crashing.
- [ ] **Step 4: Harness check:** `npm --prefix web run harness:quota`, one fire rule, 1 repeat. Expected: real verdicts and no 403. Then set a dummy all-zeros debug token in a scratch `.env.quota.local` copy and expect `AppCheck ... 403`. Restore the real token afterwards.
- [ ] **Step 5:** Commit `feat(quota): deploy config for the quota project`.

### Task 5: Project knowledge and merge

**Files:**
- Modify: `docs/firebase.md` (new section "Quota project (temporary, Sprint 2)": project id, account name, expiry ~2026-11-24, what is and isn't deployed, the commands from Tasks 2–4, debug-token file, "push and TURN are main-only", Sprint 3 note)
- Modify: `docs/queue/README.md` (the Cost constraint line: the Sprint 2 quota project `fbailogic26vrt-3058` runs to ~2026-11-24; use `harness:quota` for heavy cloud runs)
- Modify: `docs/queue/knowledge-log.md` (dated entry 2026-11-21: what changed, verification results, next steps: tuning runs before expiry, owner to request Sprint 3 by 2026-11-25 10:00 PT)
- Create: memory `quota-project-sprint2.md` and a line in `MEMORY.md`

- [ ] **Step 1:** Write the docs and the memory. `grep -rn "<the password>" .` finds nothing.
- [ ] **Step 2:** Run `bash tools/check-secrets.sh --staged`. Expected: clean. Commit `docs(quota): record the Sprint 2 quota project`.
- [ ] **Step 3:** Merge `quota-project` into `master` (`git merge --no-ff`). Push to `origin` only if the owner asks.
