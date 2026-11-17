# P03 — App shell and deploy (design)

Queue item: `docs/queue/items/P03-app-shell-and-deploy.md`. Project design: `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §2.5, §3, §5.5, §5.6.

## Instructions for the chain

- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- When you reach `superpowers:finishing-a-development-branch`, run `/pick done P03` first, which closes the item and then finishes the branch.
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute <spec path>` in place of `superpowers:writing-plans`.

## Intent

A deployed skeleton that every later item builds on. A person opens https://hearthguard-2026.web.app, signs in with Google (real use) or anonymously (the judges' path, which P14 later turns into "Try the demo"), picks one of three modes, and lands on that mode's placeholder screen. App Check is running before any Firebase call, Firestore is App Check-enforced and limited to the user's own household, local development runs on the emulators, and tests run.

## Goals

- `web/` (Vite + React + TypeScript) builds and deploys to Firebase Hosting, replacing the `hosting/` placeholder.
- Google sign-in and anonymous sign-in both work on the hosted app; sign-out works.
- Mode picker → `/hub`, `/node`, `/alerts` placeholder screens.
- App Check initialised first; **Firestore App Check enforcement turned on** (owner decision, 2026-11-17); verified requests visible in the console.
- `firestore.rules`: deny by default; a signed-in user can read and create only their own household.
- Emulator suite runs locally; the dev server talks to it.
- Vitest configured with passing tests (unit + Firestore rules).

## Non-goals

- Any AI Logic call (P06/P08). The shell only guarantees App Check is initialised before `firebase/ai` is ever imported.
- Rules, events, sources, members management, pairing/QR, push, PWA manifest, demo household content (P05, P07, P10, P11, P13, P14).
- Visual design beyond clean, readable placeholders (P15).
- GitHub CI: the repo has no remote and stays private until submission, so "tests pass" means locally.

## Anti-goals

- Committing a debug token or any secret (run `bash tools/check-secrets.sh --staged` before every commit).
- A shell that only works against the emulators: the hosted app must work for a fresh Google user and a fresh anonymous user.
- Opening Firestore wider than "own household" to make something work.

## Constraints

- Hackathon rules (spec §3): App Check required, English UI, no secrets/PII in the repo.
- Firebase SDK `firebase@^13.4.0`, Vite 8, TypeScript 7, Vitest 5 (match the spikes); React and React Router at current stable.
- Web config, reCAPTCHA site key are public and live in `docs/firebase.md`; they may be committed in `web/src/firebase/config.ts`. The debug token comes only from `VITE_APPCHECK_DEBUG_TOKEN` in a gitignored `web/.env.local`, or SDK-generated (`true`).
- Firestore rules are authored through the `firebase:firestore-rules-author` subagent.
- With Firestore enforced, every browser profile that runs a dev build against production needs a registered debug token; the hosted build uses reCAPTCHA Enterprise. Emulators do not check App Check.

## Approaches

1. **React Router + React context + Vitest (chosen).** Real URLs per mode, which P10 (push click target, alerts start URL) and P11 (QR join link) need. Small, familiar.
2. **No router, mode in context state.** Fewer dependencies, but no deep links; P10/P11 would have to add routing. Rejected.
3. **TanStack Router + Zustand.** Stronger typing, more machinery than a three-screen shell needs. Rejected.

Owner handed the how to the builder ("go ahead with your pick").

## Design

### Layout

```
web/
  index.html
  package.json            scripts: dev, build, preview, test, test:rules
  vite.config.ts          vitest config inline (jsdom for *.test.tsx)
  .env.example            VITE_APPCHECK_DEBUG_TOKEN=, VITE_USE_EMULATORS=
  src/
    main.tsx              imports firebase/app first, renders <App/>
    App.tsx               router
    firebase/
      config.ts           public web config + reCAPTCHA site key
      app.ts              initializeApp → App Check (debug token in DEV) → exports app, auth, db; connects emulators when VITE_USE_EMULATORS=1
    auth/
      AuthProvider.tsx    onAuthStateChanged → context { user, loading }
      SignIn.tsx          "Sign in with Google" (popup) and "Continue as guest" (anonymous)
      RequireAuth.tsx     redirects to /signin when signed out
    household/
      household.ts        ensureHousehold(db, uid): get households/{uid}, create if missing
      useHousehold.ts     hook: loading | ready | error
    modes.ts              Mode = "hub" | "node" | "alerts", labels, paths; last mode in localStorage
    ui/
      shell/ModePicker.tsx, Layout.tsx (header: user, household status, switch mode, sign out)
      hub/HubScreen.tsx, node/NodeScreen.tsx, alerts/AlertsScreen.tsx   (placeholders)
  test/
    firestore.rules.test.ts   @firebase/rules-unit-testing, run under emulators:exec
```

Later items add their own folders under `web/src/` (`rules`, `inference`, `sources`, `triggers`, `actions`, `demo`); P03 does not create empty ones. `household/` is created here and extended by P05/P13.

### Routes

- `/signin`: sign-in screen. Signed-in users are redirected to `/`.
- `/`: mode picker (three cards: Hub "this laptop watches", Camera node "this phone is a camera", Alerts "get alerts on this phone"). If a last mode is stored for this device it is highlighted, not auto-entered (my call: avoids trapping a judge in a mode).
- `/hub`, `/node`, `/alerts`: placeholder screens inside `Layout`, each stating what will live there.
- Anything else → `/`. Firebase Hosting rewrites `**` → `/index.html`.

### Startup order

`main.tsx` imports `firebase/app.ts` before anything renders. `app.ts` sets `self.FIREBASE_APPCHECK_DEBUG_TOKEN` in DEV (env token or `true`), calls `initializeApp`, then `initializeAppCheck` with `ReCaptchaEnterpriseProvider` and auto-refresh, then creates Auth and Firestore. Later items create `getAI(app, …)` from this same `app`, so App Check always precedes AI Logic.

### Household (minimal, extended by P05)

- Document `households/{ownerUid}`: `{ ownerUid, members: { [uid]: "owner" }, createdAt: serverTimestamp(), anonymous: boolean }`.
- After sign-in, `ensureHousehold` reads it and creates it if missing; the header shows "Household ready". This read/write is the real end-to-end check of rules + App Check enforcement.
- Anonymous users get a household too (needed now for the check). P14 replaces this with the shared demo household; cleanup of stale anonymous households is later work (noted in the knowledge log).

### Firestore rules (base)

- Default deny for every path.
- `households/{hid}`:
  - read: signed in and (`hid == request.auth.uid` or `request.auth.uid in resource.data.members`). The first clause lets `ensureHousehold` read its own not-yet-existing doc (where `resource` is null) instead of getting permission-denied; it does not widen access.
  - create: signed in, `hid == request.auth.uid`, `ownerUid == request.auth.uid`, `members` is exactly `{ [uid]: "owner" }`, `anonymous == (request.auth.token.firebase.sign_in_provider == "anonymous")`, allowed keys only.
  - update/delete: denied for now (P05/P13 open these).
- Storage rules stay deny-all (unchanged).
- Rules tests: owner can read own before it exists (not-found, not denied); owner can create/read own; a wrong `anonymous` flag is denied; another user cannot read it; cannot create someone else's id; cannot add a second member at create; unauthenticated denied; any other collection denied.

### Emulators and dev

- `firebase.json` hosting `public` → `web/dist`, SPA rewrite, `predeploy` builds `web`. Ignore rules unchanged. Delete the old `hosting/` placeholder.
- `npm run dev` (in `web/`) uses `VITE_USE_EMULATORS=1` by default via `web/.env.development` (committed, non-secret): connects Auth (9099) and Firestore (8080). Auth emulator handles both Google (fake popup) and anonymous.
- To try dev against production, set `VITE_USE_EMULATORS=0` in `.env.local` with a registered debug token.
- `npm run test:rules` = `firebase emulators:exec --config ../firebase.json --only firestore "vitest run test/firestore.rules.test.ts"` (via `npx -y firebase-tools@latest … --project hearthguard-2026`; `firebase.json` lives at the repo root).
- `npm test` = unit tests (jsdom): at least `modes.ts` storage helpers and the ModePicker routing to the three screens.

### Deploy and console

- `firebase deploy --only hosting,firestore:rules --project hearthguard-2026`.
- Console (via Chrome, per owner preference): App Check → APIs → Cloud Firestore → **Enforce**; confirm the metrics show verified requests from the hosted app. Auth and Storage stay unenforced (my call: Auth enforcement adds risk to sign-in flows for no gain yet; Storage is unused).
- Google sign-in works on `hearthguard-2026.web.app` because that domain is authorised by default; confirm in Auth → Settings → Authorized domains.

## Verification (maps to *Done when*)

1. `npm run build` passes; deploy succeeds; hosted URL returns 200 and renders the sign-in screen.
2. On the hosted app: Google sign-in (owner's account) and "Continue as guest" each reach the mode picker with "Household ready".
3. App Check: Firestore enforced; console metrics show verified requests; a request without a valid token is rejected (e.g. dev build pointed at production with an unregistered token gets permission/App Check errors).
4. Each mode card routes to its placeholder screen; refresh on `/node` still loads (rewrite).
5. `emulators:exec` runs; rules tests pass.
6. `npm test` passes.

## Left to the builder

- Styling approach (plain CSS modules or a single stylesheet; no UI library needed).
- Exact copy on placeholders; header layout.
- Whether `ensureHousehold` uses a transaction or get-then-set (single owner, either is fine).
- Unit-test details beyond the two named above.
