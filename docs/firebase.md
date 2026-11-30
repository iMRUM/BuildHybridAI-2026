# Firebase project

Set up by queue item P01 (2026-11-17). Spec: `docs/superpowers/specs/2026-11-17-p01-firebase-setup-design.md`.

## Project

| | |
|---|---|
| Project id | `hearthguard-2026` (number `766983788223`), display name "Hearthguard" |
| Plan | Blaze |
| Location | `us-central1` (Firestore and the default Storage bucket) |
| Web app | "Hearthguard Web", app id `1:766983788223:web:c5da62afc757df015d980a` |
| Hosting | https://hearthguard-2026.web.app (the `web/` app since P03) |
| Console | https://console.firebase.google.com/project/hearthguard-2026 |

## Web config (public by design)

Firebase web config, the reCAPTCHA site key and the VAPID public key are not secrets; they ship in the client bundle. Access is protected by App Check and security rules.

```ts
const firebaseConfig = {
  apiKey: "AIzaSyD7qwYkiodAY3G8tDjyooCywn87_J9daZg",
  authDomain: "hearthguard-2026.firebaseapp.com",
  projectId: "hearthguard-2026",
  storageBucket: "hearthguard-2026.firebasestorage.app",
  messagingSenderId: "766983788223",
  appId: "1:766983788223:web:c5da62afc757df015d980a",
};
```

- reCAPTCHA Enterprise site key (App Check): `6LcyIyUuAAAAAJNTzyahRtFl7B_85C0jt8lT2TH8`
  (domains: `localhost`, `hearthguard-2026.web.app`, `hearthguard-2026.firebaseapp.com`)
- FCM Web Push (VAPID) public key: `BDOQmEQxe5nmAdrJ_a_YQj2nAwkU61u2kbPKafomHVmHSWElqbR8A_QOwafHHzr2khLS6WiOEk87w1yZrfchTlk`

## Services

| Service | State | Where configured |
|---|---|---|
| Firebase AI Logic | Gemini Developer API enabled; model `gemini-3.8-flash` | `remoteconfig.template.json` param `cloud_model_name` |
| App Check | reCAPTCHA Enterprise; **enforced for AI Logic** (basic; replay **monitoring only** since 2026-11-29, P87) and **Cloud Firestore** (P03). Storage and Auth unenforced | Console |
| Auth | Google (console) and Anonymous (`firebase.json`) enabled | `firebase.json` `auth` |
| Firestore | `(default)`, `us-central1`, deny-all rules | `firestore.rules` |
| Storage | default bucket `hearthguard-2026.firebasestorage.app`, `us-central1`, deny-all rules | `storage.rules` |
| Remote Config | template with `cloud_model_name` | `remoteconfig.template.json` |
| Hosting | public dir `web/dist`, SPA rewrite, predeploy builds `web/` | `firebase.json` |
| FCM | Web Push key pair generated | VAPID key above |
| TURN relay (P27) | coturn VM `hearthguard-turn` (`us-central1-a`, e2-micro), IP `hearthguard-turn-ip`, firewall `allow-turn`; secrets `turn-shared-secret` and `turn-host`; callable `getIceServers` | `tools/turn/` |
| Email alerts (P111) | Gmail SMTP from `onEventWritten` and `escalateSweep` (nodemailer). Secrets `SMTP_USER` (the sending Gmail address) and `SMTP_APP_PASSWORD` (a Google app password; needs 2-Step Verification), set with `npx -y firebase-tools@latest functions:secrets:set SMTP_USER --project hearthguard-2026` (same for `SMTP_APP_PASSWORD`; firebase-tools stores secret names in upper case). No values in the repo. **Set both secrets before any functions deploy**: the two functions bind them, so a deploy without them fails. Members opt in on Household (`members/{uid}.emailAlerts`); addresses are read from Auth at send time, never stored. Claims `pushClaims/{eventId}__email` and `__escalation__email`. P118: the callable `sendTestEmail` (same secrets) sends a member one test email to their own address, 1 per minute and 5 per 24 h, counted in the Admin-only `households/{hid}/emailTests/{uid}` | `functions/src/email.ts`, `functions/src/testEmail.ts` |
| Phone sign-in codes (P54) | callables `createSignInCode` / `redeemSignInCode` (App Check enforced); collection `signInCodes` (sha256 ids, client deny-all). `createCustomToken` needs **Service Account Token Creator** for `766983788223-compute@developer.gserviceaccount.com` on itself (granted 2026-11-22 with `gcloud iam service-accounts add-iam-policy-binding`; IAM Credentials API was already on) | `functions/src/signInCodes.ts` |
| Emulators | auth 9099, firestore 8080, storage 9199, hosting 5000, UI 4000 | `firebase.json` `emulators` |

All CLI commands: `npx -y firebase-tools@latest <command> --project hearthguard-2026`.

## Web app (P03)

Vite + React + TypeScript in `web/`. Design: `docs/superpowers/specs/2026-11-17-p03-app-shell-design.md`.

| Task | Command (from the repo root) |
|---|---|
| Dev server (talks to the emulators) | `npx -y firebase-tools@latest emulators:start --only auth,firestore --project hearthguard-2026`, then `npm --prefix web run dev` |
| Unit tests | `npm --prefix web test` |
| Rules + emulator tests | `npm --prefix web run test:rules` (starts Firestore and Auth emulators itself) |
| Build | `npm --prefix web run build` |
| Deploy | `npx -y firebase-tools@latest deploy --only hosting,firestore:rules --project hearthguard-2026` |

Environment variables (put them in a gitignored `web/.env.local`, or the shell):

- `VITE_USE_EMULATORS`: dev uses the emulators unless this is `0`.
- `VITE_APPCHECK_DEBUG_TOKEN`: dev App Check debug token; unset means the SDK generates one and prints it to the console.

**Firestore is App Check-enforced.** A dev build pointed at production (`VITE_USE_EMULATORS=0`) needs a registered debug token in that browser profile, or every Firestore call fails. The emulators do not check App Check.

Data: `households/{ownerUid}` = `{ ownerUid, members: { <uid>: "owner" }, anonymous, createdAt }`, created on first sign-in (guests too). Rules: read own or as member; create own only, exact shape; no update/delete yet (P05/P13).

## Gemini API billing (important)

Linking Blaze moves the Gemini Developer API to the **paid tier**, and this billing account is on Google's **Prepay** model: calls fail with `429 Your prepayment credits are depleted` when the balance is $0. The project is imported into AI Studio (https://aistudio.google.com/projects); credits are bought there (Set up prepay / Buy credits). The owner bought the $5 minimum on 2026-11-17, auto-reload off. When calls start failing with 429, check the balance first.

## App Check debug tokens (development)

Debug tokens are secrets: never commit them. Options:

1. Leave `VITE_APPCHECK_DEBUG_TOKEN` unset; in dev the SDK generates a token, prints `App Check debug token: ...` in the browser console, and keeps it in that browser profile. Register it in Console → App Check → Apps → Hearthguard Web → ⋮ → Manage debug tokens.
2. Register a token there first and pass it as `VITE_APPCHECK_DEBUG_TOKEN` (shell env, or a gitignored `.env.local`).

Registered: `p01-dev` (2026-11-17). Revoke tokens that are no longer used.

Run `bash tools/check-secrets.sh --staged` before committing; it flags UUID-shaped strings (debug tokens) and email addresses.

## Owner console steps done (2026-11-17)

1. Blaze upgrade and billing link.
2. Budget alert "hearthguard": ₪30/month (≈ $8), alerts at 50/90/100%, scoped to project Hearthguard, on the billing account this project is linked to (see Console → Billing for the project). A duplicate budget created by mistake on 2026-11-17 was deleted the same day; "hearthguard" is the only project budget.
3. Google sign-in provider enabled.
4. reCAPTCHA Enterprise key created; App Check registered for the web app; enforced for AI Logic; debug token `p01-dev` registered.
5. FCM Web Push key pair generated.
6. Storage default bucket created in `us-central1` (agent, in Chrome, with the owner's go-ahead).

## Cost limits (P50, 2026-11-22)

Measured and set with the owner's approval; details and read-backs in `docs/evidence/cost.md`.

- Budget alert "hearthguard": now alerts at 25/50/90/100% of ₪30.
- Firebase AI Logic API per-user rate limit ("Generate content requests per minute per project per user per region"): 50 in every region (was 100).
- Gemini API "Request limit per model per day for a project", `gemini-3.5-flash-lite`: 10,000 (was 150,000; 2,000 briefly, raised so forgotten demo tabs cannot block judges).
- Remote Config `cloud_daily_calls` 800, `cloud_daily_frames` 300 per browser, and `cloud_enabled` (set to `false` to stop every cloud model call in the app without a deploy; open tabs re-read it every 15 minutes, so allow up to about 15 minutes).
7. Project imported into AI Studio; $5 Gemini prepay credits bought (owner).

## Verification (2026-11-17, `spikes/p01-ailogic-check`)

- Registered debug token: page output `OK: ready` (`gemini-3.8-flash`, App Check enforced).
- Unregistered dummy token (all zeros, UUID-shaped): `APP CHECK FAILED: ... AppCheck: Fetch server returned an HTTP error status. HTTP status: 403.`
- Console App Check → APIs: Firebase AI Logic "Basic - Enforced", "Replay - Monitoring only" (was "Enforced" until 2026-11-29), 100% verified requests.
- Why replay is not enforced (P87, owner 2026-11-29): replay enforcement needs a limited-use token per request, i.e. a reCAPTCHA Enterprise exchange per AI call. On a busy hub a burst of exchanges got a 403, and the App Check SDK then refused every call from the page for 24 h (`appCheck/throttled`), so every cloud double-check failed open. The app now uses the standard App Check token through `web/src/firebase/ai.ts` (`appAI`). Sending standard tokens while replay is enforced fails with `401 Firebase App Check token is invalid`, so change the console setting before deploying code that drops limited-use tokens.
- `emulators:exec --only firestore,auth "echo EMULATORS_OK"` printed `EMULATORS_OK`.
- https://hearthguard-2026.web.app returned HTTP 200.

## Verification (2026-11-18, P03 web app)

- Deployed `hosting,firestore:rules`; `/`, `/node`, `/alerts` return HTTP 200 (SPA rewrite).
- Console → App Check → APIs → Cloud Firestore: **Enforced** (2026-11-18). Auth and Storage stay unenforced.
- Hosted app: "Continue as guest" and "Sign in with Google" each reach the mode picker with "Household ready"; mode screens load and survive a refresh.
- Negative: a dev build pointed at production with an unregistered debug token gets `AppCheck ... HTTP status: 403` and "Household error: Missing or insufficient permissions".
- Console App Check metrics (checked ~30 min later): Cloud Firestore 94% verified / 6% unverified (the 6% is the deliberate bad-token test), Enforced; AI Logic 100% verified. Authentication shows "Monitoring" 78% / 22%.

## Storage retention

Event snapshots live at `households/{hid}/events/{eventId}/snapshot.{jpg|png}` and are deleted after 7 days by a bucket lifecycle rule (`storage.lifecycle.json`). The rule is a bucket setting, not part of `firebase deploy`; apply it once by hand:

```
gcloud storage buckets update gs://hearthguard-2026.firebasestorage.app --lifecycle-file=storage.lifecycle.json
```

Verify:

```
gcloud storage buckets describe gs://hearthguard-2026.firebasestorage.app --format="json(lifecycle_config)"
```

Storage rules (`storage.rules`) allow a snapshot only for events whose actions include push or escalate, written once by the household primary, under 2 MB, jpeg or png. They read Firestore, so the Storage service agent needs Firestore access (Firebase grants this when rules are deployed from the CLI).

Snapshots are fetched cross-origin from the web app, so the bucket needs a CORS config (`storage.cors.json`). Deploy-time step, needed if the snapshot fails to load with a CORS error:

```
gcloud storage buckets update gs://hearthguard-2026.firebasestorage.app --cors-file=storage.cors.json
```

## Cloud Functions and push alerts (P10)

`onEventWritten` (us-central1, 2nd gen, nodejs22) sends a web push when an event is `confirmed`, its actions include `{type:"push"}` and `notifiedAt` is null. Deploy (never include `remoteconfig`):

```
npx -y firebase-tools@latest deploy --project hearthguard-2026 --only functions,hosting,firestore,storage
```

Deploy notes:

- Run the first `deploy --only storage` interactively and accept the Storage to Firestore role grant. If reads fail afterwards, grant `roles/firebaserules.firestoreServiceAgent` to `service-766983788223@gcp-sa-firebasestorage.iam.gserviceaccount.com`.
- On the first Functions deploy, expect an Eventarc service-agent permission error (retry after a few minutes) and an Artifact Registry cleanup-policy prompt.
 Function logs: `npx -y firebase-tools@latest functions:log --only onEventWritten`.

### Push test tool

`functions/scripts/push-test.mjs` writes a confirmed event as the hub does (event first, then the snapshot upload, then `snapshotPath`). It uses Application Default Credentials and project `hearthguard-2026`. The household id is the owner's uid.

```
node functions/scripts/push-test.mjs --hid <uid>               # push + snapshot
node functions/scripts/push-test.mjs --hid <uid> --no-snapshot # push only
node functions/scripts/push-test.mjs --hid <uid> --sound-only  # sound action: no push, no snapshot
```

It prints the event id and the ISO write time. `--emulator` targets the test emulators (Firestore 8180, Storage 9289), e.g. `npx -y firebase-tools@latest emulators:exec --config firebase.test.json --project hearthguard-2026 --only firestore,storage "node functions/scripts/push-test.mjs --emulator --hid h1"`. `functions/scripts/test-snapshot.jpg` is an original generated gradient.

### Push on Pixel 7a

Verified 2026-11-18 on the owner's Pixel 7a. The alerts view was installed as an app from Chrome, and the phone was signed in with the hub's account.

- **Latency:** the function sent the push 1.4–2.2 s after the event was written (`createdAt` → `notifiedAt`).
  - With the screen **locked**, the notification reached the lock screen "within a few seconds".
  - It also arrived with the screen unlocked.
- **Tapping the notification** opens `/alerts/<hid>/<eventId>` in the installed app.
  - The snapshot loads.
  - **Seen it** and **False alarm** write `ack.kind` `seen` / `false_alarm`.
- **Sound-only event:** no push (`notifiedAt` stays null), no Storage object, and `snapshotPath` stays null.
- **Duplicate device registrations:** the browser tab and the installed app each registered a token. The first send pruned the stale token, leaving one device.
- **Deploy-time steps were both needed on this project:**
  - The Storage service agent lacked `roles/firebaserules.firestoreServiceAgent`. Without it, snapshot reads fail with `storage/unauthorized`, so it was granted by hand.
  - The bucket needed `storage.cors.json`. Without it, `getBlob` is blocked by CORS.
  - CORS can take about a minute to take effect after `gcloud storage buckets update`.
- **"Client is offline":** a phone switching networks (for example when it is plugged into USB) can briefly show "Household error: … client is offline". It recovers on reload.

## Quota project (Sprint 3, Vertex AI only)

Set up 2026-11-27. The Sprint 3 lab account owns Google Cloud project `fb-ailogic26vrt-3323` (number `1097032918633`, billing on, free until **Sun 2026-11-30 14:00 PT**, the submission deadline). Its address and password stay out of the repo.

**Firebase cannot be added.** The lab account is Editor without `resourcemanager.projects.setIamPolicy`, and `addFirebase` fails with 403 from the API, the CLI and the console alike (project label `firebase-core=disabled`). So there is no hosted copy, no AI Logic, no App Check and no `--mode quota` harness on Sprint 3. `web/src/firebase/config.ts`'s `QUOTA` still names the dead Sprint 2 project; do not use `--mode quota`.

What works (verified 2026-11-27): Vertex AI from the gcloud config `hearthguard-quota` (laptop and Pi): Veo (`veo-3.1-fast-generate-001`), and Gemini `gemini-3.1-pro-preview` and `gemini-3.5-flash-lite` on the `global` endpoint. `tools/clipgen` (deadline guard moved to 2026-11-30 14:00 PT), `tools/mediagen` and `tools/livecap` (oracle labels) default to this project. Run batches on the Pi. Also created, unused: reCAPTCHA Enterprise key `hearthguard-quota-web` and an empty Firestore `(default)` in `us-central1`.

App-path evals (the harness) still need AI Logic, so they run only on `hearthguard-2026`, billed.

## Quota project (temporary, Sprint 2, ended 2026-11-22)

A second Firebase environment for heavy cloud work, set up 2026-11-21. Design: `docs/superpowers/specs/2026-11-21-quota-project-design.md`.

| | |
|---|---|
| Project id | `fbailogic26vrt-3058` (number `820208179144`), Blaze, free (no card) |
| Account | the Sprint 2 lab account from the Devpost email. Its address and password stay out of the repo (no PII); set `QUOTA_ACCOUNT` to the address (it is in `login:list`) for the commands below. |
| Expires | about **2026-11-24**. The project is then deleted; nothing judged depends on it. |
| Web app | "Hearthguard Web (quota)", app id `1:820208179144:web:3353df3037520cb863d2fd` |
| Hosting | https://fbailogic26vrt-3058.web.app |
| reCAPTCHA Enterprise key | `hearthguard-quota-web` `6LeVLysuAAAAAEZoo16XsZ0x6hrGAw7ZmLVbPNf9` (localhost, both quota hosting domains) |
| App Check | enforced for AI Logic (basic; replay off) and Cloud Firestore. Debug token `quota-dev`, value only in the gitignored `web/.env.quota.local` |
| Services | AI Logic (Gemini Developer API, AI monitoring on), Auth (Anonymous, Google), Firestore and Storage in `us-central1`, Remote Config |
| Not there | Cloud Functions, push (no VAPID key, so push reports "unsupported"), TURN, the Storage lifecycle and CORS settings |

**How to use it.** Vite mode `quota` selects this project (`web/src/firebase/config.ts`, `selectEnv`). Without a mode, everything stays on `hearthguard-2026`.

| Task | Command (from the repo root) |
|---|---|
| Harness, uncapped | `npm --prefix web run harness:quota` (spend is tracked under `hearthguard.quota.spentUsd`, apart from P06's $1.50) |
| Dev server against the quota backend | `npm --prefix web run dev:quota` (never the emulators) |
| Deploy the copy | `npx -y firebase-tools@latest deploy --config firebase.quota.json --project quota --account "$QUOTA_ACCOUNT" --only hosting,firestore,storage,remoteconfig --force` |

Notes:

- The CLI has both accounts (`login:list`); the owner's stays the default. Always pass `--project quota --account "$QUOTA_ACCOUNT"`, and never deploy `functions` there.
- The BuildHybridAI-2026 Chrome profile is managed and shows "Security error" on non-Google sites, the quota web.app included. Use it for the console only; open hosted pages in the owner's profile.
- For a later sprint account: update `QUOTA` in `config.ts`, the `quota` alias in `.firebaserc`, and this section.
