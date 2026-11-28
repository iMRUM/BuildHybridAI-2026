# P14 Try-the-demo household Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One click on "Try the demo" signs a guest in, seeds their own household with four bundled clip cameras and demo timings, and opens the hub; a daily function deletes guest households older than 24 h.

**Architecture:** `web/src/demo/` holds the clip catalogue, the seeder and the start/restart flow. `sources/file.ts` falls back to the catalogue's clip URL, so no binding or file picker is needed. A Vite plugin serves `assets/demo/` at `/demo/` in dev and emits it into `dist/demo/`. `functions/src/guestSweep.ts` holds a dependency-injected sweep, scheduled daily from `index.ts`.

**Tech Stack:** Vite + React 19 + TypeScript, Firebase JS SDK 13 (Auth, Firestore), firebase-functions v2 + Admin SDK, Vitest, Firebase emulators.

**Spec:** `docs/superpowers/specs/2026-11-28-p14-try-the-demo-household-design.md`

## Global Constraints

- No deploys (hosting, rules, functions, Remote Config) and no production writes without the owner's explicit approval; emulators only.
- Do not restyle hub components (HubScreen, hub.css, EventTimeline, HybridPanel, banners) beyond the one banner line in Task 5.
- No clip copies in git; only `assets/demo/` files already listed in `assets/LICENSES.md`.
- English UI copy, no em dashes in new copy.
- Never symlink `web/node_modules`; run `npm ci` in `web/` and `functions/` of the worktree.
- Commit messages end with the two attribution lines (Co-Authored-By / Claude-Session).

## Review Focus

1. SignIn redirects as soon as `user` is set: the demo must finish seeding before the hub mounts, or the hub loads zero sources. Pinned in Task 4 (redirect waits while the demo runs).
2. Blocked localStorage (private window): demo cameras still play from the catalogue URL. Pinned in Task 1.
3. Seeding twice (double click, StrictMode, Retry): no error and no duplicates. Pinned in Task 3.
4. Non-anonymous and fresh (< 24 h) households must survive the sweep, including when many non-guest households exist. Pinned in Task 6.
5. Hosting rewrite `/!(assets)/**` must not turn `/demo/*.mp4` into index.html. Pinned in Task 2 (built file present; Hosting serves files before rewrites, checked with the hosting emulator in Task 7).

---

### Task 1: Demo clip catalogue and file-source fallback

**Files:**
- Create: `web/src/demo/catalog.ts`, `web/src/demo/catalog.test.ts`
- Modify: `web/src/sources/file.ts` (`createFileSource`)
- Test: `web/src/sources/file.test.ts` (new)

**Interfaces:**
- Produces: `DEMO_SOURCES: readonly (Source & { clip: string })[]` (ids/names/rooms/clips/modalities exactly as the spec table: `demo-kitchen` "Kitchen camera" "Kitchen" `fire-unattended.mp4` video; `demo-counter` "Counter camera" "Kitchen counter" `cat-counter.mp4` video; `demo-hallway` "Hallway camera" "Hallway" `fall.mp4` video; `demo-nursery` "Nursery mic" "Nursery" `baby-crying.mp3` audio; all `kind: "file"`); `DEMO_CLIPS: readonly string[]` (the four file names); `demoClipUrl(sourceId: string): string | undefined` returning `/demo/<clip>`.

- [ ] Step 1: tests: `demoClipUrl("demo-kitchen") === "/demo/fire-unattended.mp4"`, `demoClipUrl("other") === undefined`; every `DEMO_SOURCES` room is distinct; `createFileSource({id:"demo-hallway",kind:"file",...}, undefined).status()` is not `"needs-input"`, while an unknown id with no binding still is.
- [ ] Step 2: run `cd web && npx vitest run src/demo src/sources/file.test.ts`; expect FAIL.
- [ ] Step 3: implement; in `createFileSource` use `pickedFiles.get(doc.id) ?? binding?.fileUrl ?? demoClipUrl(doc.id)`.
- [ ] Step 4: re-run; expect PASS. Commit `feat(P14): demo clip catalogue; file sources fall back to bundled clips`.

### Task 2: Serve and bundle the clips

**Files:**
- Create: `web/vite/demoClips.ts` (plugin), `web/vite/demoClips.test.ts`
- Modify: `web/vite.config.ts`, `web/tsconfig*.json` only if the new folder needs including

**Interfaces:**
- Consumes: `DEMO_CLIPS` from Task 1.
- Produces: `demoClips(dir = resolve(__dirname, "../../assets/demo")): Plugin`: `configureServer` middleware serving `GET /demo/<name>` for names in `DEMO_CLIPS` (correct `Content-Type` video/mp4 or audio/mpeg, `Accept-Ranges`/range support is not required if Chrome plays it; else use `sirv`-like streaming with ranges), and `generateBundle` emitting each as asset `demo/<name>`.

- [ ] Step 1: test: calling the plugin's `generateBundle` with a fake `this.emitFile` emits exactly `demo/fire-unattended.mp4`, `demo/cat-counter.mp4`, `demo/fall.mp4`, `demo/baby-crying.mp3` with non-empty sources.
- [ ] Step 2: run, expect FAIL; implement; run, expect PASS.
- [ ] Step 3: `cd web && npm run build && ls dist/demo` lists the four files. Commit `feat(P14): serve and bundle the demo clips at /demo/`.

### Task 3: Seed the demo household

**Files:**
- Create: `web/src/demo/seed.ts`, `web/test/demo.emulator.test.ts`
- Modify: `web/src/rules/rulesRepo.ts` (`createCustomRule` gets optional `id`)

**Interfaces:**
- Consumes: `DEMO_SOURCES`; `saveSource`, `setBuiltinOverride`, `updateSettings`.
- Produces: `DEMO_CAT_RULE_ID = "demo-cat-counter"`; `DEMO_COOLDOWN_SEC = 120`; `DEMO_UNATTENDED_SEC = 30`; `seedDemo(db: Firestore, hid: string): Promise<void>`; `createCustomRule(db, hid, input, id?: string): Promise<string>` (with `id`, `setDoc` at that id).
- `seedDemo`: no-op when `households/{hid}/sources/demo-kitchen` exists; else writes the four sources (with their fixed ids), the custom rule (name "Cat on the kitchen counter", modality visual, detect "a cat on the kitchen counter", sources `["demo-counter"]`, severity info, actions `[{type:"sound",sound:"bark",on:"detecting"}]`, cooldownSec 120, confirmInCloud false, enabled true), built-in overrides `{cooldownSec: 120}` for `unattended-fire`, `person-fallen`, `baby-crying`, and `updateSettings({unattendedWindowSec: 30})`. Writes the marker source `demo-kitchen` last so a half-done seed reruns.

- [ ] Step 1: emulator test (real rules, anonymous user, after `ensureHousehold`): `seedDemo` then `listSources` returns the 4 ids; `listRules` contains `demo-cat-counter` with the bark action and built-ins at cooldown 120; household `settings.unattendedWindowSec === 30`; calling `seedDemo` twice in parallel and again after resolves without error and still 4 sources.
- [ ] Step 2: `cd web && npm run test:rules` expect FAIL; implement; expect PASS (whole rules suite green). Commit `feat(P14): seed a guest's demo household`.

### Task 4: Start and restart the demo

**Files:**
- Create: `web/src/demo/useDemo.ts`, `web/src/demo/useDemo.test.tsx`
- Modify: `web/src/auth/SignIn.tsx`, `web/src/auth/SignIn.test.tsx`, `web/src/ui/shell/ModePicker.tsx` (only if needed), `web/src/App.tsx`

**Interfaces:**
- Consumes: `seedDemo`, `ensureHousehold`.
- Produces: `startDemo(deps?: { signIn?: () => Promise<User>; signOut?: () => Promise<void>; seed?: (uid: string, isAnonymous: boolean) => Promise<void>; restart?: boolean }): Promise<void>`; `useDemoAction(opts: { restart: boolean }): { action: FirstScreenFooterAction; running: boolean; error: string | null }`: label "Try the demo" / "Restart the demo", on click runs `startDemo` then `navigate("/hub")` and `setLastMode("hub")`.
- SignIn: remove "Continue as guest" and the `signInGuest` prop; default `demo` comes from `useDemoAction({restart:false})`; the `user` redirect is skipped while the demo is running; demo errors show in the existing alert banner.
- App: `<Route index element={<DemoAwareModePicker />} />` or equivalent passing `demo` only when `useAuth().user?.isAnonymous`.

- [ ] Step 1: tests: SignIn renders "Sign in with Google" and "Try the demo", no "Continue as guest"; clicking "Try the demo" with a fake deferred `startDemo` keeps SignIn mounted (no redirect) while a user appears, then ends at `/hub`; a rejected start shows the alert. ModePicker footer shows "Restart the demo" for an anonymous user, nothing for a Google user. `startDemo({restart:true})` calls signOut before signIn; seed receives the new uid.
- [ ] Step 2: run, FAIL; implement; run `cd web && npm test`, PASS (update the P78 SignIn test that expects "Continue as guest"). Commit `feat(P14): Try the demo on sign-in, Restart the demo for guests`.

### Task 5: Demo line in the pause banner

**Files:**
- Modify: `web/src/inference/router/NanoPauseBanner.tsx`, `web/src/inference/router/ui.test.tsx`

**Interfaces:**
- Consumes: `useAuth()`.
- Copy (exact): `DEMO_BANNER_LINE = "These cameras are bundled demo clips, not your camera. Turn on cloud vision to see the rules fire (capped)."`, shown only when the banner shows, the user is anonymous, and cloud vision is not on.

- [ ] Step 1: tests: with `AuthProvider value={{user:{isAnonymous:true}}}` and Nano unavailable the line shows; with a non-anonymous user it does not.
- [ ] Step 2: FAIL, implement, PASS. Commit `feat(P14): pause banner explains the demo clips`.

### Task 6: Sweep guest households after 24 h

**Files:**
- Create: `functions/src/guestSweep.ts`, `functions/test/guestSweep.emulator.test.ts`
- Modify: `functions/src/index.ts`

**Interfaces:**
- Produces: `GUEST_MAX_AGE_MS = 24*60*60*1000`; `type SweepDeps = { now(): number; deleteUser(uid: string): Promise<void>; deleteFiles(prefix: string): Promise<void> }`; `sweepGuestHouseholds(db: Firestore, deps: SweepDeps, opts?: { maxAgeMs?: number; pageSize?: number; maxPerRun?: number }): Promise<{ deleted: number; kept: number; failed: number }>`.
- Algorithm: page through `households.where("anonymous","==",true)` (no composite index) by document id with `pageSize` (default 200); for each doc whose `createdAt` is before `now - maxAgeMs` (a missing `createdAt` counts as old), `db.recursiveDelete(ref)`, `deleteFiles("households/<hid>/")`, `deleteUser(hid)` (auth/user-not-found ignored); one failure is logged and counted, not fatal; stop after `maxPerRun` (default 1000) deletions.
- index.ts: `export const sweepGuests = onSchedule({ schedule: "every 24 hours", region: "us-central1", timeoutSeconds: 540 }, ...)` wiring `getAuth().deleteUser`, `getStorage().bucket().deleteFiles({ prefix })`, logging the counts.

- [ ] Step 1: emulator test: seed an old anonymous household with `sources`/`events` subdocs, a fresh anonymous one, an old non-anonymous one, and 3 old anonymous with `pageSize: 2`; after the sweep only the old anonymous ones (and their subcollections) are gone; `deleteFiles` and `deleteUser` were called with their prefixes/uids; a `deleteUser` throwing `{code:"auth/user-not-found"}` still counts as deleted; another throwing error counts as failed and the rest continue.
- [ ] Step 2: `cd functions && npm run test:emulator` FAIL; implement; PASS; `npm run build` and `npm test` PASS. Commit `feat(P14): daily sweep of guest households older than 24 h`.

### Task 7: End-to-end check in the emulators, docs

- [ ] Step 1: run emulators (`auth,firestore,storage`) and `npm run dev` in the worktree; on a fresh Playwright Chrome profile click "Try the demo": the hub shows the four cameras live within seconds; reload keeps them; screenshot to the item's evidence folder if one exists.
- [ ] Step 2: with Nano unavailable (Playwright Chromium), the banner shows the demo line; turning on cloud vision is one consent click. Cloud calls against the emulator setup may be unavailable (AI Logic hits the real backend); record what was and was not verified.
- [ ] Step 3: build and serve `dist` with the hosting emulator; `curl -sI localhost:5000/demo/fall.mp4` returns `video/mp4`, not HTML.
- [ ] Step 4: Remote Config: confirm `remoteconfig.template.json` holds `cloud_daily_calls`, `cloud_daily_frames`, `cloud_enabled`; existing `config.test.ts` covers parsing. Note in the item log.
- [ ] Step 5: full suites: `cd web && npm test && npm run build && npm run test:rules`; `cd functions && npm test && npm run build && npm run test:emulator`. Commit.
