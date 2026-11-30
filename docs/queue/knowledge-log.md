# Knowledge log

Dated entries, newest last. Grep, do not read whole.

## 2026-11-17: P01 Firebase project setup done

- **Changed:** project `hearthguard-2026` on Blaze, all services initialised from the repo root (see `docs/firebase.md`). AI Logic works from the browser with App Check enforced (`OK: ready`). Model `gemini-3.8-flash`, also in Remote Config `cloud_model_name`. `tools/check-secrets.sh --staged` should run before every commit (it is not a hook yet).
- **Blocker found and resolved:** spec §3's "AI Logic at no cost on the free tier" does not hold on Blaze: the Gemini API becomes paid tier, and this billing account is Prepay. The owner bought $5 of credits in AI Studio (project imported there). Calls fail with HTTP 429 when the balance hits $0: check the balance first. Cloud prompt-tuning (P06) should watch spend.
- **Gotchas for later items:** a fresh project's AI Logic calls can 403 (`USER_PROJECT_DENIED`) for ~20 min after `init ailogic`; App Check debug tokens live only in env / gitignored files; Firestore, Storage and Auth are NOT App Check-enforced yet (P03/P05/P10 decide); `firebase deploy --only remoteconfig` overwrites console edits.
- **Next:** P02 (Nano spike) and P03 (app shell and deploy) are unblocked.
- **Owner owes:** (1) every commit's author email is the owner's personal Gmail; before the repo goes public, decide whether to switch `user.email` to a GitHub noreply address and rewrite history (needs a force-push; P18 or earlier). (2) Optional: add `tools/check-secrets.sh --staged` as a pre-commit hook.
- **Deferred minors from review:** spike error text points at a missing `.env.example`; scanner `--staged` header parsing can be fooled by added lines starting `++ ` or quoted paths; the scanner test file is skipped entirely; spike `MODEL_NAME` duplicates Remote Config; hosting placeholder is the stock init page; emulator hub/logging/functions ports unpinned (5000 clashes with macOS AirPlay); spike call has no timeout.

- 2026-11-17 owner decision: keep the repo private until submission; the author-email rewrite happens in the go-public step (P18/P20), before the first public push.

## 2026-11-17: P02 on-device Nano spike done — GO on Linux

- **Changed:** throwaway `spikes/nano` page proves Firebase AI Logic `ONLY_ON_DEVICE` + webcam JPEG + `responseConstraint` JSON schema works on the Linux hub (Chrome 157, RTX 4060). 54/54 replies valid JSON. Windows fallback not needed.
- **Numbers:** cold 10.0 s (first since Chrome start), warm median 5.0–6.3 s, p95 6.5–6.8 s per batched 3-rule frame check. Plan the router (P08) around ~1 check per camera per ~6 s.
- **Model:** Chrome still has `v3Nano` 2025.8.8 (not "Nano 4"); flag `prompt-api-for-gemini-nano-multimodal-input` already on. If Chrome updates the model, re-measure.
- **Prompt lessons for P06/P08:** say "any open flame, including a candle" — Nano sees a candle but says "no fire"; define `confidence` as P(match) (it flips between 0.00 and 0.99 for "no"); ask `personPresent` once at top level (inconsistent per item); notes are good for the alert text.
- **Blockers:** none.
- **Next:** P03 (app shell) is the other unblocked phase-A item; P06/P08 can use these prompt lessons.
- **Owner owes:** nothing new. Optional: real-flame and real-cat frames for P04 footage, since phone photos of a flame were weak.

## 2026-11-18: P03 app shell and deploy done

- **Changed:** https://hearthguard-2026.web.app now serves the `web/` app (Vite + React 19 + React Router 8). Google and guest sign-in, mode picker, three placeholder screens, `households/{uid}` created on first sign-in. Base `firestore.rules`: own household only. **Firestore is App Check-enforced** (Auth monitoring, Storage unenforced).
- **For later items:** import `app`/`auth`/`db` from `web/src/firebase/app.ts` and create `getAI(app, …)` from the same `app` (App Check is already initialised). Put code under `web/src/<area>/`; route screens live in `web/src/ui/{hub,node,alerts}`. `npm --prefix web test` (unit, jsdom) and `npm --prefix web run test:rules` (emulators: rules + integration tests in `web/test/`). A dev build against production needs a registered debug token because Firestore is enforced.
- **Gotchas:** the `firebase:firestore-rules-author` subagent cannot start in this Claude Code build (tool names don't match): author rules inline with the `firebase:firestore-rules-creation` skill. `.env*` files are blocked by the owner's permission rules; pass env vars in the shell or a `web/.env.local` the owner creates. Console App Check metrics lag ~15–30 min after first traffic.
- **New work (not queued yet):** cleanup of guest households (every "Continue as guest" leaves a `households/{uid}` doc; P14's demo household should replace this); sign-in should return to the deep link it came from (P11 QR join link); small shell polish (sign-out error, friendly household error + Retry).
- **Blockers:** none.
- **Next:** P05 (rules and events model) and P07 (sources and triggers) are unblocked.
- **Owner owes:** nothing new.

## 2026-11-18: P05 rules and events model done

- **Changed:** the shared data layer is in `web/src/rules/`: types, 7 built-ins with first-draft prompts, merge, cooldown, stillness, presence/unattended logic and Firestore repos. Household roles are now `primary`/`secondary` (P03's `"owner"` is read as primary by code and rules). `firestore.rules` covers `households/{hid}/{members,sources,rules,events,presence}`. Spec: `docs/superpowers/specs/2026-11-18-p05-rules-and-events-model-design.md`.
- **For later items:**
  - **P08:** call `rulesForSource`, `resolveFireRule` (fire is one Nano question, `FIRE_DETECT`), `PresenceTracker` (`dirtyRooms` → `savePresence`), `StillnessTracker` and `CooldownGate`.
  - **P06/P08:** write events through `createEvent` / `recordCloudVerdict`. The spec calls the second one `updateEventVerdict`, but the code name wins. Both bound model output to the rules' limits. A verdict and a pending→final status change are allowed once only.
  - **P10/P13:** `notifiedAt`/`escalatedAt` are Admin-SDK-only, and secondaries can only set `ack`. Membership changes are still denied to clients: P13 owns invites and where invite emails live (member profiles hold no email).
  - **P15:** built-in overrides are partial (`setBuiltinOverride` merges).
- **Deferred minors (for the owning items):**
  - P15: add a `resetBuiltinOverride` (deleteField) helper.
  - P08: `StillnessTracker` ignores long gaps between frames; reset the run after about 2 missed heartbeats.
  - P09/P10: `watchRules`/`watchEvents` have no `onError` callback.
  - P09/P15: `updateSettings`/`saveSource` don't validate client-side.
  - Rules accept duplicate `modalities`.
  - A `cloud` verdict may be added to an event created as `confirmed`.
  - P13 or later: remove the legacy `{uid:"owner"}` household-create path from the rules.
- **Blockers:** none. The new rules are not deployed yet; the next `hosted:firebase` deploy carries them.
- **Next:** P06 (needs P02 and P05) and P09 (needs P05 and P07) move closer; P10 (needs only P05) is unblocked now.
- **Owner owes:** nothing new. Optional: review the 7 first-draft prompts in `web/src/rules/builtins.ts`.

## 2026-11-18: P06 cloud verifier and audio rules done

- **Changed:** `web/src/inference/cloud/` is the cloud half of hybrid. It confirms visual candidates from 1–5 frames, classifies a ~5 s audio clip against all active audio rules in one call, writes the alert sentence, and never reads a failure as "no" (failures come back as `ok:false` → `decide` = `undecided`). `tools/harness/` scores it in Chrome (`npm --prefix web run harness`).
- **Harness result:** `gemini-3.5-flash-lite` with prompt v2.
  - unattended-fire: 100% precision / 100% recall.
  - smoke-alarm: 67% / 100%. Microwave beeps and a kettle whistle are false alarms at 0.99.
  - baby-crying: 100% / 88%.
  - `gemini-3.8-flash` missed half the real smoke alarms and is 2.5× slower. Spend so far: $0.10 of $5.
- **Blocker found and fixed:** `gemini-3.8-flash`, the model in the *deployed* Remote Config, rejects `thinkingLevel MINIMAL` with HTTP 400. The verifier now picks a level per model and retries without one.
- **For later items:**
  - **P08:**
    - Follow `web/src/inference/cloud/README.md`.
    - On `undecided`, **fail open** for critical rules.
    - Pass `MediaRecorder` blobs as-is; the codec suffix is stripped.
    - `usage` gives token counts for the per-household cap.
  - **P07:** the cloud cannot tell an appliance beep or a kettle whistle from a smoke alarm. The audio trigger should pre-filter: a ~3 kHz band, separate beeps rather than a continuous tone, and the T3/T4 timing.
  - **P14/P19:** rerun the harness once the owner's cat, fall and attended-fire footage lands (P04). Fall and attended fire are unmeasured so far.
  - **Next hosted deploy (P10 or P13):** `remoteconfig.template.json` now defaults to flash-lite / v2. Deploying it switches the live model; remember that `--only remoteconfig` overwrites console edits.
- **Gotchas:**
  - The agent cannot type debug tokens into the Firebase console; the owner pastes them. App Check debug tokens are per origin, so the harness (`localhost:5180`) has its own token, `p06-harness`.
  - Harness clips are served via a `/repo/` dev middleware limited to `assets/` and `tools/harness/clips/`.
- **Owner owes:** (optional) revoke `p06-harness` when tuning ends; decide when to deploy the new Remote Config defaults.

## 2026-11-18: P07 sources and triggers done

- **Changed:** `web/src/sources/` (live sources, bindings, `SourceManager`) and `web/src/triggers/` (pure detectors, `TriggerEngine`, `startPipeline`, the `/debug/triggers` page). The usage guide is `web/src/triggers/README.md`.
- **For later items:**
  - **P08:**
    - `frame-candidate` gives you `jpeg` (640 px), plus `recentFrames()` with up to 5 frames for the cloud confirm. Call `p.boost()` after a match.
    - `audio-event` has `clip()`, which returns WAV covering 4 s before to 1 s after the sound, and `alarmPattern`, which is `"t3"`, `"t4"` or null. The hint never suppresses anything. Use it to reject cloud smoke-alarm matches that have no T3.
    - An `alarm-pattern` event can follow a spike for the same sound and carry the spike's `at`.
  - **P11/P17:** extend `StreamSource` (implement `open()`), then `manager.registerKind("webrtc" | "rtsp", factory)`. Nothing in `triggers/` changes.
  - **P09:**
    - The manager does not restart an ended source, so P09 owns the restart experience.
    - A picked-file source is `needs-input` after a reload; a URL source comes back by itself.
    - The hub tab must stay visible, because video sampling slows to about 1 per second when hidden.
- **Gotchas:**
  - Vite will not serve files outside `web/`. To use `assets/demo` as a URL source in dev, serve it with CORS headers. Otherwise the canvas is tainted.
  - `fire-unattended.mp4` has no audio track.
  - Chrome needs camera and mic permission for `localhost:5177`, and the owner clicks Allow.
- **Deferred minors (from the final review):**
  - The samplers' `Date.now()` is not the injectable clock.
  - Removing a file source does not revoke its object URL.
  - A forced heartbeat before the first frame encodes a black JPEG.
  - A listener that throws breaks a sampler tick.
  - Nothing restarts an ended source.
  - The debug log shows "motion motion".
- **Owner owes:**
  - (a) Register an App Check debug token for the dev origin, or run the harness, and send one WAV clip through `classifyAudio` to confirm `audio/wav` is accepted. If it isn't, P08 falls back to MediaRecorder WebM.
  - (b) Optionally, play a smoke-alarm clip near the laptop in an empty room and check for the T3 badge.
- **Next:** P08 (router) is now unblocked: P02, P05, P06 and P07 are all done. P09, P11 and P17 are also unblocked.


## 2026-11-18: P09 hub dashboard done

- **Changed:** `/hub` is the real dashboard in `web/src/ui/hub/`:
  - a hybrid strip with Nano status, counts and decision details;
  - source tiles with a live preview, verdict, badge, and per-source Retry / Reconnect / Pick file;
  - a live event timeline that shows each event's decision path.
  - The screen depends on a typed `HubRouter` interface (`routerPort.ts`). Until it is wired, `disconnectedRouter` shows no counts and reports the real Nano status. `watchEvents` gained `onError`. Spec: `docs/superpowers/specs/2026-11-18-p09-hub-dashboard-design.md`.
- **For later items:**
  - **P08 / follow-up (not done here, P08 not merged yet):**
    - Add `web/src/ui/hub/routerAdapter.ts`, which maps P08's router onto `HubRouter`: `recent` = `log`, `audioClipsUploaded` = `cloud.audio`, `state` as is, `model` from `deviceModel`, and `Banner` = `NanoPauseBanner` + `CloudVisionConsent`.
    - The hub owns the pipelines and calls `router.attach(sourceId, pipeline, source)` / `detach`.
    - Please add `sourceId` to P08's `Decision`. Until then, tiles match decisions by name + room.
    - The adapter must tolerate attach/detach of ended sources.
  - **P15:** visual polish starts from `hub.css`; the rules editor has no entry point on the hub yet.
  - **P14:** `?fakeRouter=1` is dev-only. The demo must run the real router.
- **Gotchas:**
  - `npx vitest run` without `--exclude 'test/**'` runs the emulator suites, which **clear the shared emulators** and wipe other sessions' data. Use `npm test`.
  - `track.stop()` does not fire `ended`. To simulate an unplug, dispatch `new Event("ended")` on the track.
  - React StrictMode runs effect cleanup on mount, so own long-lived objects (routers) in an effect, not in `useMemo`.
- **Deferred minors (final review):**
  - A late sampler rejection from an old run can stop a reconnected source.
  - Dismissed cloud-only events read as alarms. P08 doesn't write them today.
  - Fail-open detection needs the rule to be loaded.
  - The model pill flashes "unavailable" before the first probe returns.
  - When the router is disconnected but Nano is ready, only muted text says cameras aren't being checked.
  - `disconnectedRouter` has no `.catch` for an injected probe.
  - The ack copy says "Seen", where the spec says "Seen by you".
  - Ended sources stay attached to the router.
  - A failed remove brings the tile back on the next refresh.
- **Blockers:** none.
- **Next:** wire the router adapter as soon as P08 merges. P15 is closer: it still needs P12.
- **Owner owes:** nothing (the webcam check was done on 2026-11-18, see the P09 Log).

## 2026-11-18: P08 on-device router and hybrid loop done

- **Changed:** `web/src/inference/router/` is the hybrid core: one batched Nano check per frame, cloud confirmation for `confirmInCloud` rules (fail open on `undecided`), audio straight to `classifyAudio`, and a pause plus consented, capped cloud vision when Nano is missing. Every decision is attributed and counted. Usage: `web/src/inference/router/README.md`. Debug page: `/debug/router`.
- **Verified live:** all four Done-when on the emulators with real Nano and cloud calls. See the P08 item Log.
- **For later items:**
  - **P09:**
    - Mount `createFirebaseRouter(hid)` behind `acquireHubLock(hid)`, attach every pipeline, and use `NanoPauseBanner` and `HybridCounter` (`useRouterStats` for everything else).
    - Fix the debug page's minors in the real hub page: release the lock if router creation throws, and check `cancelled` after each await so cameras stop on unmount.
    - `router.stop()` does not cancel in-flight checks or confirmations.
  - **P12:** events carry `actions`; act on `confirmed` events (and `pending` → `confirmed` updates).
  - **P14/P19:** rooms count as *attended* for the first unattended window after the hub starts (P05 start floor). In the demo, start the hub at least 2 minutes before the fire scene, or the first fire is the "people present" warning. A live fire clip keeps the fire camera busy; presence cameras still get a turn via aging (6 s).
  - **P16:** on-device prompts live in code (`DEVICE_PROMPT_VERSION = 2`); Nano's yes/no "person present" was unreliable, and a strict people count works. Nano's `confidence` on "no" answers is confidence in "no", so only `match && confidence ≥ 0.5` counts.
- **Gotchas:**
  - Each new worktree's dev tab generates a new App Check debug token; register it, or copy the root `web/.env.local` with a registered token.
  - Another session's emulator tests can wipe the shared Firestore emulator mid-test.
- **Deferred minors (final review):**
  - The cooldown is consumed before `createEvent`, so a failed write suppresses the next detection.
  - The Nano timeout does not cancel the underlying prompt.
  - A cloud-vision frame counts against the daily cap at enqueue.
  - `framesUploadedWithoutCause` is 0 by construction, not measured.
- **Blockers:** none.
- **Next:** P12 (needs P11), P14 (needs P04) and P16 are now unblocked on P08's side. P09, P10, P11 and P21 remain open.
- **Owner owes:**
  - (optional) Play `assets/demo/smoke-alarm.mp3` near the hub mic and check that a T3 is detected. The router drops cloud smoke-alarm matches that have no T3/T4.
  - (optional) Revoke `p08-dev` when done.

## 2026-11-18: P22 router wired into the hub done

- **Changed:** `/hub` runs P08's real router through `web/src/ui/hub/routerAdapter.tsx`, so the hybrid strip, decision log, Nano status and pause/consent banner are live. P08's `Decision` now carries `sourceId`, and tiles match decisions by id.
- **Verified live:** all Done-when in the owner's Chrome on the emulators with a real Nano check and a real cloud confirmation. See the P22 Log.
- **Gotchas:**
  - `p08-dev` is revoked (App Check 403). The owner registered a new debug token; it lives in the git-ignored `.worktrees/P22/web/.env.local`. Copy it to the root `web/.env.local` for later sessions.
  - After the emulators restart, a stale guest sign-in shows "Household error: … client is offline". Sign out, then continue as guest.
- **Deferred minors (final review):**
  - No retry after "Running in another tab" or a failed start; a reload is needed.
  - `watchRules` has no error callback, so a denied rules read leaves the hub "running" with zero rules (a P05 gap).
  - A second hub tab still opens its cameras and pipelines.
- **New work (owner to decide):**
  - In the first 2 minutes after the hub starts (P05 start floor), the tile said "Unattended fire" while the written event was "Fire or smoke (people present)". The tile verdict (`ui/hub/verdict.ts`) reads the shared FIRE_DETECT match, not the event outcome. P15 or a small item could align them.
- **Blockers:** none.
- **Next:** P10 (in progress elsewhere), P21, P11. P14 still waits on P04.
- **Owner owes:**
  - (optional) Revoke the debug token in the App Check console when the hackathon ends.

## 2026-11-18: P10 push alerts and alerts view done

- **Changed:** this is the caregiver side.
  - The Cloud Function `onEventWritten` pushes text-only FCM notifications to primaries when an event is `confirmed` and has a `push` action.
  - `/alerts` is an installable feed, and `/alerts/<hid>/<eventId>` is the detail screen: snapshot, verdict line, Seen it / False alarm.
  - Snapshots are server-gated: Storage rules refuse an upload unless the event has push or escalate. They are deleted after 7 days.
  - Verified on the Pixel 7a: the lock-screen push arrives within seconds; the function sends 1.4–2.2 s after the write.
- **Deployed:** functions, hosting, Firestore and Storage rules to hearthguard-2026. This includes the P05–P09 rules and the P08/P22 hub that were pending. Remote Config was not deployed.
- **For later items:**
  - **Hub (new work):** nothing calls `uploadEventSnapshot` yet. The hub must call `createEvent` → `uploadEventSnapshot(deps, hid, eventId, rule.actions, jpegBlob)`, which sets `snapshotPath` itself. Until then, real events show "No snapshot".
  - **P13:**
    - Escalation reuses `functions/src/notify.ts` (`buildMessage`, `primaryUids` → add secondaries, plus a claims pattern).
    - Widen `storage.rules` for `clip.webm`.
    - `escalatedAt` is still untouched.
  - **P21:** a signed-out tap on a notification lands on the mode picker. The sign-in return should honour the `/alerts/<hid>/<eventId>` deep link.
  - **P15:** the alerts UI uses plain styles (`web/src/ui/alerts/alerts.css`).
  - **Emulator tests now run on isolated ports through `firebase.test.json`** (auth 9189, firestore 8180, storage 9289), so they no longer collide with a dev emulator in another worktree. New emulator tests should read hosts via `web/test/emulatorHosts.ts`.
- **Gotchas:**
  - **Storage cross-service rules** need the Storage service agent to hold `roles/firebaserules.firestoreServiceAgent`. A non-interactive deploy did not grant it, so it was granted by hand.
  - **The bucket needs `storage.cors.json`**, or `getBlob` is CORS-blocked.
  - **`gcloud` and ADC logins expire.** Re-run `gcloud auth login` and `gcloud auth application-default login`, then set the quota project to hearthguard-2026.
  - **The first 2nd-gen deploy** hits an Eventarc service-agent delay; retry after about 4 minutes.
  - **The service worker pins firebase 13.4.0.** Update `web/public/firebase-messaging-sw.js` when the SDK is bumped.
- **Deferred minors:**
  - Refresh-on-mount writes once per Alerts mount (no per-session guard).
  - `claimed-elsewhere` logs at error level.
  - Ack buttons re-enable before the live ack arrives.
  - `push-test --hid` is not validated.
- **Blockers:** none.
- **Next:** P13 (unblocked by P10), P21, P11. Plus the new hub snapshot-wiring item.
- **Owner owes:** nothing required. Optional: decide on App Check enforcement for Storage and Firestore, and when to deploy the Remote Config defaults.

## 2026-11-18: P23 tile shows the decided rule done

- **Changed:** router decisions for frame and vision checks now carry `decidedRuleIds` and `heldRuleIds` (`inference/router/stats.ts`), and the hub tile (`ui/hub/verdict.ts`) names the decided rule. "Watching…" appears when a match decided nothing yet. Cooldown-held matches keep the earlier verdict. The tile and the timeline agree live, in the start floor and after it.
- **For later items:** P15 / the debug page can show `decidedRuleIds` next to `ruleIds` (deferred minor). Anything else reading `HubDecision.ruleIds` should know it lists every rule the check *asked about*, not the one decided.
- **Live-check tip:** Vite won't serve `assets/demo/` (403 outside `web/`). Serve the folder with a small CORS-enabled local HTTP server and add the clip as a URL source.
- **Blockers:** none.
- **Next:** P24, P21, P11, P13.
- **Owner owes:** nothing.

## 2026-11-18: P24 hub uploads event snapshots done

- **Changed:** real push alerts now carry the picture.
  - After each event whose rule pushes or escalates, the hub router uploads the triggering frame through P10's `uploadEventSnapshot`. The upload is fire-and-forget, so the alert never waits.
  - Audio alerts (baby crying, smoke alarm) send the camera frame nearest the sound, from the same device.
  - Uploads count in "frames that left the home" (`framesUploaded.snapshot`).
  - Failures are logged as `snapshot` decisions and never retried.
- **Verified:** on the Pixel 7a, the alert detail showed the frame of a lit lighter (on-device 98%, cloud confirmed 99%). Tests: 499 unit, 92 emulator.
- **Deployed:** hosting only, from the P24 branch, to hearthguard-2026, for the live check. Master gets the same code when P24 merges.
- **Gotchas:**
  - A new worktree has no `web/.env.local`, so a hosting build from it lacks the production config. Copy it from the root checkout before deploying from a worktree.
  - `getBlob` does not run in Node emulator tests. Use `getMetadata` there.
- **For later items:**
  - **P13:** escalated events already upload their snapshot (the `escalate` action). Only the clip remains.
  - **P14:** the demo household's bundled clips go through the same router. Demo push rules will upload snapshots, so the demo hid needs Storage access under the rules.
- **Deferred minor:** an injected `uploadSnapshot` that throws synchronously would skip the cloud confirm. The real helper is async.
- **Blockers:** none.
- **Next:** P21, P11, P13.

## 2026-11-18: P21 sign-in return and shell polish done

- **Changed:**
  - Signed-out deep links survive sign-in: `/signin?next=<path+query>`, checked by `safeReturnTo` in `web/src/auth/returnTo.ts`, which allows same-app paths only. P11's QR `/node?…` links and P10's `/alerts/<hid>/<eventId>` notification links now land where they point.
  - Household errors show plain text (denied, offline or other) with Retry, in the header, the hub and the debug screens. `retryHousehold()` re-runs them all, and coming back online runs it too.
  - A failed sign-out is reported.
- **For later items:**
  - **P11:** build join links as a normal same-app path with a query. `RequireAuth` keeps both. Use `signInPath(target)` if you send someone to sign-in yourself.
  - **P15:** the sign-out error and Retry button use plain classes in the header flex row.
  - **Anything that shows household errors:** render `<HouseholdError state={…} />`, never `household.message`.
- **Deferred minors:**
  - After sign-out, `next` keeps the previous user's page for the next person on a shared device.
  - Retry also reloads screens that were already fine.
- **Blockers:** none.
- **Next:** P11, P13, then P24's follow-ups.
- **Owner owes:** nothing.

## 2026-11-19: P13 escalation and second contact done

- **Changed:**
  - **Backup contacts.** A primary invites one through `/household`: a one-time link or QR code, valid for 24 h, at most 5 open per household. The invitee accepts at `/join/<hid>/<inviteId>`. Six callables (`functions/src/members.ts`) are the only way to change membership:
    - `createInvite`, `previewInvite`, `revokeInvite`, `acceptInvite`, `setMemberRole`, `removeMember`;
    - every check runs inside a transaction, and no email is stored;
    - `users/{uid}` records which household a member joined.
  - **Escalation.** `escalateSweep` runs every minute. It pushes "Backup alert: …" to secondaries for confirmed `escalate` events that are still unacknowledged after `settings.escalateAfterSec` (default 60). It waits inside a run, so pushes land at about 60 s. It ignores events older than 1 h and stops retrying 10 min after an event was due.
  - **App behaviour for members.** The web app resolves the household a member joined. Alerts follow it, and the hub runs only for the owner.
  - **Rules.** Firestore rules add `invites` (primaries can read) and `users` (each user reads their own). The legacy `"owner"` household-create path is removed.
- **Verified live:** backup push 60.6 s after an unacknowledged unattended fire, with the hub closed. "Seen it" at 28 s prevented it. The second account joined from the Pixel. Details are in the P13 item Log.
- **Deployed:** functions, Firestore rules and indexes (a new collection-group index on `events`), hosting. Remote Config and Storage were not deployed. Cloud Scheduler was enabled by the deploy.
- **Gotchas:**
  - **A callable can deploy without its public invoker** if the deploy hits a `gcf-admin-robot` auth deadline. The app then gets a 403 before the function runs. Check with `gcloud run services get-iam-policy <name>` and add `allUsers` → `roles/run.invoker`.
  - **Leaving the hub before the cloud verdict leaves an event `pending`,** and pending events never escalate. Keep the hub open until the cloud confirms.
  - **Each fire test needs a fresh hub.** The hub's fire cooldown is in memory, so reload it with no source, wait out the 2-minute start floor, then add the clip.
  - **A public site can't load clips from localhost.** Chrome blocks it unless local-network access is granted. Upload the file through the hub's file input instead.
- **Rulings made during execution (owner may revisit):**
  - **Re-opened links.** A member who reopens their used link goes to Alerts; the owner opening their own link sees "This is your own household." Preview checks owner/member before invite state.
  - **Leaving.** Any non-owner member, including a promoted primary, can leave.
  - **Re-checks.** Abandoned escalations are re-checked once a minute until they age out of the 1 h window. That costs about 50 cheap reads per stale event.
  - **Guest sign-in.** A guest who signs in with Google on the Join screen leaves their anonymous household behind. There is no account linking.
- **Deferred minors (for P15 or a follow-up):**
  - **Household screen:** a revoked invite's link and QR stay on screen; the delay input is sticky after the first edit and re-saves on blur; watcher and clipboard errors stay until the next action.
  - **Test gaps:** the alerts `useHousehold` loading and error branches; the hub owner path; clipboard and QR failures.
  - **Sweep log:** it counts `no-devices` as `sent`.
  - **Hub (seen in the live check):** after a confirmed unattended fire, the hub logged a later "Fire or smoke (people present)" for the same clip, about 22 s later, with no people in it.
- **New work:**
  - Escalation clip upload: record about 5 s around an `escalate` event and upload `clip.webm`, widening the Storage rules (router/hub area).
  - The hub's presence verdict flipping to "people present" mid-clip (above).
- **Blockers:** none.
- **Next:** P19 needs only P14 and P15 now. P11 is in progress elsewhere.
- **Owner owes:** nothing required. Optional: App Check enforcement on the callables and Firestore; deploying the Remote Config defaults.

## 2026-11-19: P17 RTSP cameras via go2rtc done

- **Changed:**
  - `web/src/sources/rtsp.ts` adds `RtspSource`, using WebRTC from a local go2rtc.
  - Added `SourceManager.addRtsp` and an RTSP row in Add source.
  - `tools/go2rtc/` holds `run.sh`, `publish.sh <video>` and the config, plus a README with setup steps.
  - Camera URLs and passwords never reach Firestore. The go2rtc address and stream name are kept only in the browser's local storage, and real cameras go in a gitignored `tools/go2rtc/go2rtc.local.yaml`.
- **For the demo video (P19):**
  - Run `tools/go2rtc/run.sh` and `tools/go2rtc/publish.sh <your recording>`, then in the hub add stream `fakecam`.
  - The tile behaves like any camera, and the same rules fire.
- **Gotchas:**
  - go2rtc keeps the WebRTC link up when the camera drops, so `RtspSource` watches incoming video bytes instead. It ends the source after 10 s without video.
  - Remote WebRTC audio needs a media-element sink before Web Audio hears it.
  - In the live run the first fire confirmation showed "Cloud didn't answer", although cloud audio calls succeeded. That is the router's confirm path (P25 area), not RTSP.
- **Deferred minors:** five small `RtspSource` and `run.sh` robustness items, listed in the P17 item Log.
- **Owner owes:**
  - Optionally try the hosted app against local go2rtc, which may show Chrome's local-network-access prompt.
  - Optionally try the Windows steps on the fallback hub.

## 2026-11-19: P25 unattended fire no longer flips to "people present"

- **Changed:** `VisualDecider` keeps a per-room fire latch. Once a room's fire resolves unattended, later fire matches there stay unattended until no fire has been seen there for the unattended window (default 2 min). One false Nano `personPresent` (it reads the teddy bear in `fire-unattended.mp4` as a person) can no longer turn an unattended fire into "Fire or smoke (people present)". A person seen before a fire still gives `fire-attended`.
- **Verified live:**
  - ~7 min of `fire-unattended.mp4` on the hosted hub gave 2 unattended-fire events and no people-present event, despite two false sightings.
  - A lighter held by a person gave `fire-attended`.
  - Tests: 597 unit tests pass.
- **Deployed:** hosting only, from the P25 branch, for the live check. Master gets the same code when P25 merges.
- **Gotchas:**
  - `npm run dev` uses the emulators unless `VITE_USE_EMULATORS=0`.
  - Against production, localhost fails with `auth/unauthorized-domain`, and its App Check debug token isn't registered. Live checks go through a hosting deploy.
  - The hub has no "Seen it" button. Acknowledge on the alert page, or write the event's `ack` field.
- **Deferred minors (from the final review):**
  - An out-of-order older frame can shorten the latch (a `Math.max` guard fixes it).
  - A camera covered only by `fire-attended`, in a room another camera latched, gets `no-rule` during the latch.
  - The latch entry is left as-is when `unattended && !rule`; it expires on its own.
  - Optional tests: one at `window - 1` ms, and fire on a second camera refreshing the latch.
  - The latch is lost on hub reload (a spec non-goal).
- **Blockers:** none.
- **Next:** P26 (escalation clip upload) and P16 no longer overlap P25 once it merges.
- **Owner owes:** nothing.

## 2026-11-19: P11 Phone camera node done

- **Changed:**
  - A phone streams camera and mic to the hub over WebRTC, with signaling in Firestore under the source (`session/current`, `nodeCandidates`, `hubCandidates`).
  - Pairing is by QR from the hub's Add source panel.
  - The phone owns recovery (ICE restart, then a fresh session). The hub answers only while it holds the hub lock, and restarts a phone source by itself.
  - A `cmd` data channel carries hub-to-node commands. Ping works; P12 adds `play-sound` through `CommandChannel` handlers (see `web/src/sources/webrtc/README.md`).
  - `VITE_ICE_SERVERS` (a JSON list of RTCIceServer) overrides public STUN.
- **Merged with P17:** phone and RTSP sources sit side by side, and phone wiring lives in the owner-only `OwnerHub`.
- **Pixel 7a check:** all six checks pass, run over USB with a local TURN relay. Details are in the P11 Log.
- **Blocker found:** on Android 17, Chrome on this Pixel had no local-network access (`ACCESS_LOCAL_NETWORK` uid mode `ignore`, though "Nearby devices" was allowed). With STUN only, a phone and hub on one Wi-Fi never connect, and nothing says why. The laptop's ufw also drops inbound UDP by default.
- **New work:** a node-screen hint when ICE fails, plus a TURN fallback (hosted TURN credentials, or a relay on the hub).
- **Next:** P27 (phone over home Wi-Fi), then P12 (rule actions and sounds); both are unblocked by P11 and share `web/src/sources/webrtc`.
- **Owner owes:**
  - Remove the temporary ufw rule: `sudo ufw delete allow in on wlp0s20f3 proto udp from 10.210.191.0/24`.
  - Decide on a TURN provider for the demo, if phones must work over home Wi-Fi.

## 2026-11-19: P27 Phone node on home Wi-Fi done

- **What changed:** phones that cannot reach the hub directly (Android 17 LAN block, laptop firewall) now go through a self-hosted coturn relay on a Compute Engine e2-micro (`tools/turn/`). Credentials come from the callable `getIceServers`, one username per user per UTC day. Secrets stay in Secret Manager. A direct path still wins whenever one works. The node screen shows "Can't reach the hub" when no path works and keeps retrying. The phone streams 720p at 15 fps.
- **Production fix:** P11's WebRTC signaling Firestore rules had never been deployed, so pairing was denied in production. They are now deployed (the same rules as master).
- **Verified live:** Pixel on Wi-Fi through the relay (720p, about 330 ms RTT from Israel to `us-central1`), the outage hint and recovery without a tap, and a laptop node on a direct host pair.
- **Blockers:** none.
- **New work:**
  - Hosting serves `index.html` as cacheable, so phones can run a stale bundle for a while after a deploy. Set `Cache-Control: no-cache` for `index.html`.
  - Hardening minors from the review: stale-while-revalidate for credentials, bail out of an ICE restart if the peer is live again after the fetch, try/catch in the hub's `answerFresh`, negative caching after callable failures, prefetch only for households that can pair, expiry independent of client clock skew, `startup.sh` retries and no default-config window on first boot, `deploy.sh` network and firewall checks.
- **Next:** P12 (rule actions and sounds), now unblocked by P11; it shares `web/src/sources/webrtc`. Then P28 (recheck the direct LAN path).
- **Owner owes:**
  - Watch relay egress: about $0.08 per relayed hour, about $60/month if a phone is relayed 24/7. Stop the VM (`gcloud compute instances stop hearthguard-turn --zone us-central1-a --project hearthguard-2026`) when not demoing, and delete the VM, IP and firewall rule after 2026-12-16 (`tools/turn/README.md`).
  - Remove the temporary ufw rule from P11 if it is still there.
  - Optional: move the relay to `me-west1` (Tel Aviv, about $7-8/month) if latency matters for the video.

## 2026-11-19: P16 Extra built-in rules done (rules scored, shipped off)

- **Changed:**
  - The harness gained 14 labelled CC0 audio clips for glass breaking and call for help, including hard negatives: dishes, a door slam, cheering, children playing, and TV dialogue.
  - Cloud prompt v4 was added but is not the default.
  - The audio tile-label bug is fixed: audio decisions now carry `decidedRuleIds`.
- **Result:** on `gemini-3.5-flash-lite` with v2, glass reaches 83% precision / 50% recall and help 83% / 63%, both below the bar. The owner chose to ship both built-ins disabled. Full tables are in the P16 Log.
- **Findings for other items:**
  - **Remote Config:** the live `cloud_model_name` is still `gemini-3.8-flash`. On it, smoke-alarm reaches 60% precision / 43% recall, against 67% / 100% on flash-lite. Switch it to flash-lite (P06 already says so). This matters for the demo's smoke alarm.
  - **Smoke alarm on flash-lite:** with v2 it still matches microwave beeps and a kettle whistle at 0.99. The precision of 67% comes from that.
  - **Flash-lite audio:** it sometimes names unrelated sources ("microwave beeping" for a shout). Batching 4 rules per call may hurt. The v4 data suggests per-rule wording can shift other rules' recall.
- **Gotchas:**
  - `build.sh` mixes random noise, so a rebuild changes every noisy clip byte-for-byte. Restore the clips you didn't mean to change.
  - The web dev server in a worktree has no `.env.local`. A temporary untracked Vite config with `envDir` set to the main checkout's `web/` works, as the harness's `HARNESS_ENV_DIR` does.
- **New work:**
  - Stove-left-on visual rule (stretch, saved by the owner).
  - Optional: a v5 audio prompt or per-rule calls to get glass and help over the bar on flash-lite without hurting baby-crying.
- **Blockers:** none.
- **Next:** switch Remote Config `cloud_model_name` to flash-lite before the demo.
- **Owner owes:** the Remote Config switch, which publishes a Remote Config change on the shared project.

## 2026-11-19: Remote Config switched to flash-lite

- **Changed:** deployed `remoteconfig.template.json` (`firebase deploy --only remoteconfig`). Live template v2 has `cloud_model_name = gemini-3.5-flash-lite` and `cloud_prompt_version = 2`. v1 had `gemini-3.8-flash` and no prompt version.
- **Why:** on 3.8-flash, smoke-alarm reached precision 60% / recall 43%. On flash-lite it reaches 67% / 100% (P16 harness). This closes the "Owner owes" item in the P16 entry.
- **Roll back:** publish Remote Config version 1.

## 2026-11-19: P29 index.html no-cache on Hosting — done

- **Changed:** Hosting now sends `no-cache` for `index.html` (directly and through deep links), the FCM service worker and the manifest. `/assets/**` is `public, max-age=31536000, immutable`. The SPA rewrite no longer catches `/assets/*`, so a missing hashed asset returns 404. Check any time with `tools/check-cache-headers.sh https://hearthguard-2026.web.app`.
- **Verified:** live checker 11/11 PASS. The Pixel picked up a new bundle on the first reopen after a deploy (checked over wireless adb + Chrome DevTools).
- **Gotchas:**
  - Header and rewrite globs match the request path including its leading `/`, so `!(assets)/**` still matches `/assets/x`. Use `/!(assets)` plus `/!(assets)/**`.
  - When you add a new top-level route whose name starts with `assets`, check it.
  - Phones that cached `index.html` under the old 1-hour header can be stale one last time, until that hour runs out.
- **Live deploys:** hosting was deployed from this branch four times. The current live build is master at `ae162c1`'s web code plus this config.
- **Blockers:** none. **Next:** none from this item. **Owner owes:** nothing.

## 2026-11-20: P26 escalation clip upload — done

- **Changed:** escalated events now carry about 5 s of video.
  - When an `escalate` rule matches on-device, the hub records that camera, using MediaRecorder WebM. Audio escalate rules start recording on the sound.
  - The event holds the recording from the moment it is written. It uploads `households/{hid}/events/{eventId}/clip.webm` and sets `clipPath` only once the event is confirmed or fails open. A dismissed event's clip never leaves the hub.
  - The alert detail plays the clip in a loop, with the snapshot as its poster. The hub strip counts "video clips left the home".
- **Verified:**
  - Unit 840, emulator 138, build OK.
  - Live on hearthguard-2026: an Unattended fire from `assets/demo/fire-unattended.mp4` uploaded a 731 KB, 5.37 s clip. It plays on desktop Chrome and on the Pixel 7a. Push-only fire events uploaded no clip.
- **Deployed:** storage rules and hosting from the P26 branch. The live web build is this branch until it merges.
- **Decisions made for the owner:**
  - Clips are allowed for `escalate` events only, not push events. The item's Decided section said so; its Done-when said "push/escalate".
  - Recording starts at the on-device match, about 1–6 s after the trigger, not at the trigger itself. Starting at every trigger would encode video every 20–30 s on idle heartbeats on every camera, because Unattended fire covers all cameras. The cost: a clip of a fast event (the fall itself) starts slightly after it.
- **Deferred minors (from the final review):**
  - "Clip uploading…" shows for 30 s even when no clip will come (a mic-only source, or no recording).
  - The hub details label "Video clips sent to backup contacts" overstates: the clip goes to household Storage, and escalation may never fire.
  - A recording replaced while running, or on a detached source, escapes `stop()`. It ends on its own 5 s timer, so nothing leaks.
- **Gotchas:**
  - **Live-testing unattended fire:** the hub treats every room as attended for 2 minutes after it starts. Nano also counts a hand holding a lighter as a person.
  - **Reliable test:** add a video-file source with no people in its own room, and wait 2 minutes.
  - **Pixel checks without touching the phone:** `adb forward tcp:9333 localabstract:chrome_devtools_remote`, then CDP `Runtime.evaluate` on the page.
- **Blockers:** none. **Next:** P15 / P14. **Owner owes:** nothing.

## 2026-11-20: P12 rule actions and sounds — done

- **Changed:** rules now act.
  - The router emits `onConfirmed` for every event that ends `confirmed`. The hub's action runner plays `sound` actions on the hub, the detecting phone (`play-sound` over the WebRTC `cmd` channel), or all devices.
  - `siren` loops on the hub until every covered event is acked, Stop is pressed, or 3 min pass.
  - Built-in bark, clap, siren and chime sounds, plus household uploads (Storage `households/{hid}/sounds/{id}` + Firestore, primary only, under 1 MB).
  - A device's own playback mutes its own audio triggers for the sound's length + 2 s.
  - See `web/src/actions/README.md`.
- **Verified:** unit 920, emulator 149, typecheck clean. On the Pixel 7a over USB, all four manual checks pass: cat photo → bark on the phone with the cooldown holding; siren on the hub for unattended fire, stopping on "Seen it"; an uploaded sound on the phone; the sound-off banner.
- **Merged master (P26)** with conflicts in the router: both the clip recording and `onConfirmed` now run at every confirm point.
- **Not deployed:** the Firestore and Storage rules for `sounds` ship with the next deploying item.
- **Gaps:** the own-sound mute was checked on a hub file source with audio, not the hub mic. Chrome's mic permission for localhost was never granted. The code path is the same.
- **Gotchas:**
  - Emulator Google sign-in opens a popup outside the Chrome MCP tab group; drive it with `xdotool` + `xwd`, or have the owner click it.
  - Phone and hub must sign in as the same emulator account.
  - Source "Remove" has an inline "Yes" confirm.
  - A trusted tap on the phone page: CDP `Input.dispatchTouchEvent` (needed for the audio-unlocking Start tap).
- **Blockers:** none. **Next:** P15 (rules editor and design polish; it needed P12). P28 and P30 are unblocked now that P12 frees `web/src/sources/webrtc`. **Owner owes:** nothing.

## 2026-11-20: P30 WebRTC relay hardening done

- **What changed:**
  - Relay credentials: stale-while-revalidate, so a refresh never delays an ICE restart, and a 60 s negative cache after a failure (`console.warn`, at most once a minute).
  - The phone no longer ICE-restarts a peer that came back live during the credential fetch.
  - The hub still answers when the fetch rejects.
  - `tools/turn`: coturn is masked before its first install, the secret read is retried, the secret never appears in argv, `selftest.sh` exits PASS/0 or FAIL/1 with a unique user per run, and `deploy.sh` checks the network and reconciles the `allow-turn` ports.
- **Verified:**
  - 929/929 web tests, tsc and shellcheck clean.
  - Live VM: `deploy.sh` and a reset, coturn active, self-test PASS.
  - Debian 12 container: the first-boot mask path works.
  - Details are in the P30 Log.
- **Blockers:** none.
- **New work (not queued, after judging):**
  - P30 item 5: prefetch relay credentials only for households that can pair a phone. Until then, guest hubs log a warning once a minute.
  - P30 item 6: expiry independent of the client clock (a relative TTL from `getIceServers`, then a functions deploy).
  - Review minors: a warn-again test assertion, a README rotation note, and the network compare in `deploy.sh`.
- **Next:** P28 once P15 lands (they share `web/src/ui/node`).
- **Owner owes:** nothing new. The relay VM was reset once during the test and is running.

## 2026-11-21: P15 rules editor and design polish done

- **What changed:**
  - The hub has a Rules drawer: built-in toggles and editors, custom rules, source and action pickers, and a Nano "Test on a camera" preview.
  - One visual system across shell, hub, node, alerts, household and join, with loading, empty and error states on every screen.
  - The Pixel 7a check fixed the phone header, alert rows and alert detail (`491d2dc`).
- **Verified:** web 995/995, rules 151/151, build OK. Pixel 7a checked in light and dark (details are in the P15 Log).
- **Gotchas for phone checks:**
  - `adb reverse` ports 5173, 9099, 8080 and 9199 make the phone use `localhost`, a secure context, so the camera works.
  - Phone Chrome keeps an emulator user from an earlier run; after an emulator restart it shows "You're offline" (invalid refresh token). Sign out and sign in again.
  - Event docs can be seeded through the Firestore emulator REST API with `Authorization: Bearer owner`. Client writes of hand-made events hit the rules' 1000-expression limit.
- **Blockers:** none.
- **Not yet seen on a device:** the node "Live" pill (needs P28 or the relay) and a real Nano test from the rules drawer.
- **Next:** P28 (it shares `web/src/ui/node`, now free), then P14 / P19.
- **Owner owes:** optional: run "Test now" in the rules drawer on the laptop in Chrome with Nano before recording the demo.

## 2026-11-21: P31 stove-left-on built-in done (ships disabled)

- **What changed:**
  - New visual built-in `stove-left-on`: per-rule presence window (600 s), `attended` and `yielded` outcomes, and a 60 s per-camera yield to fire.
  - `presenceNeeded` now covers any enabled unattended-condition rule.
  - Harness on-device scoring mode; CC0/PD stove clips.
  - `firestore.rules` accepts a `stove-left-on` override.
- **Verified:**
  - Harness: device precision 56% / recall 100% after two wording rounds (bar 0.8); cloud 100/100 ($0.0248).
  - Live hub: the stove fired after 10 min unattended, and the cloud confirmed it. A person in the room gives `attended`.
  - Tests: 943 web, 43 harness, 150 rules.
- **Ships `enabled: false`:** Nano calls cold stoves "on". Every device match is cloud-confirmed, so enabling it costs cloud calls on cold stoves, not false alerts.
- **Blockers:** none.
- **New work (not queued):**
  - Throttle `attended`/`yielded` log records to state changes.
  - Nano says "fire" on steaming pans. The cloud dismisses it, but an `unattended-fire` event is still written as a false-alarm-avoided entry.
- **Owner owes:**
  - Whether to enable `stove-left-on` (a one-line flip, or a per-household override).
  - Induction-hob footage, if wanted, for a rescore.

## 2026-11-21: Sprint 2 quota project set up as a temporary test lab

- **What changed:**
  - Devpost's Sprint 2 account (the Sprint 2 lab account, arrived 2026-11-20, lasts ~4 days) has project `fbailogic26vrt-3058` (Blaze, free). It is a second Firebase environment, not a move: the judged app stays on `hearthguard-2026`.
  - Set up there: web app, AI Logic (Gemini Developer API), App Check (reCAPTCHA Enterprise; enforced for AI Logic and Firestore), Anonymous + Google sign-in, Firestore and Storage in `us-central1`, Remote Config. No Functions, push or TURN.
  - Vite `--mode quota` selects the quota config (`web/src/firebase/config.ts` `selectEnv`); push reports "unsupported" there. Scripts `dev:quota`, `build:quota`, `harness:quota`. The harness has no cap in quota mode and tracks spend under `hearthguard.quota.spentUsd`.
  - `.firebaserc` alias `quota`; `firebase.quota.json` deploys hosting, firestore, storage and remoteconfig only.
  - Spec `docs/superpowers/specs/2026-11-21-quota-project-design.md`, plan `docs/superpowers/plans/2026-11-21-quota-project.md`.
- **Verified:** https://fbailogic26vrt-3058.web.app guest → "Household ready"; `/node` loads; `hearthguard-2026.web.app` unchanged. Harness quota run, unattended-fire: 14 calls, 7 TP / 7 TN, 0 errors. A dummy debug token gets AppCheck 403. Tests: 1015 web, 44 harness.
- **Gotchas:**
  - The BuildHybridAI-2026 Chrome profile (managed lab account) shows "Security error" on non-Google sites, the quota web.app included. Open hosted pages in the owner's profile.
  - The console's Firestore location list did not load; `firestore:databases:create "(default)" --location us-central1 --project quota --account "$QUOTA_ACCOUNT"` worked.
  - `firebase login:add` is interactive: run it in a normal terminal, not with `!`.
- **Next:** use the quota days for big harness runs (every rule, repeats, model comparison) and cloud rehearsals before ~2026-11-24.
- **Owner owes:** request a Sprint 3 account before Wed 2026-11-25 10:00 PT (it would arrive ~2026-11-27, in time for the demo recording).

## 2026-11-21: P28 direct LAN path recheck done (works after a permission toggle)

- **What changed:** On the Pixel 7a (Android 17, Chrome 157), Chrome's local-network permission was stuck in a stale `REVOKED_COMPAT` state although "Nearby devices" showed Allow. Toggling Settings → Apps → Chrome → Permissions → Nearby devices off and on fixes it; the hub then selects a direct UDP pair (`prflx`/`host`, RTT 4-6 ms) instead of the TURN relay, with ufw at default DROP and no LAN rule. The node "Can't reach the hub" hint and the webrtc README name the toggle (it kills Chrome, so tap Start after).
- **Blockers:** none.
- **Consequence for the demo:** with the toggle done, the Pixel streams direct on home Wi-Fi; the relay VM is only a fallback and can stay stopped while recording at home.
- **Next:** P32 (in progress elsewhere), then P14 / P19 once P04 footage lands.
- **Owner owes:** nothing new. The leftover P11 ufw rule (UDP from 192.168.10.0/24) was deleted in this session.

## 2026-11-21: P32 cloud tuning on the quota project done; prompt v5 live

- **What changed:**
  - Full harness comparison on the quota project (174 calls per run): flash-lite v2/v3/v4 and gemini-3.8-flash v2/v4. Table in `docs/queue/items/P32-cloud-tuning-on-the-quota-project.md`.
  - New cloud prompt v5 (v2 plus v4's call-for-help guidance). Owner chose it: `LATEST_PROMPT_VERSION` and Remote Config `cloud_prompt_version` = 5. Model stays `gemini-3.5-flash-lite`.
  - Harness fixes: video seek and load timeouts, audio duration without a media element, a media error marks the clip instead of ending the run.
- **Results (flash-lite, audio P/R):** v5 smoke 67/100, baby 100/83, glass 100/73, help 100/75 (v2 was help 88/58, glass 92/80). Fire and stove 100/100 in every config.
- **Not fixed by any wording or model:** microwave-beeps and kettle-whistle are called a smoke alarm on every repeat. gemini-3.8-flash catches every call for help but misses real smoke alarms (R55–73) and is ~3× slower.
- **Gotchas:** the harness tab must stay visible; Chrome stalls video decoding in a covered window and visual calls then fail as "video never loaded". Runs on 3.8-flash take ~30 min each.
- **Next:** P04 footage would let person-fallen and fire-attended be scored. If the smoke false alarms matter for the demo, try a structured "sound source" field in the audio schema, not more wording.
- **Owner owes:** nothing for P32.
- **Verified live (2026-11-21):** hosting deployed to `hearthguard-2026` (bundle `index-BM5UMRT9.js` contains the v5 help guidance). Remote Config deployed: `cloud_prompt_version` 5, `cloud_model_name` unchanged. The harness against the main project reads "Remote Config: model gemini-3.5-flash-lite, prompt v5 (source: remote)".

## 2026-11-21: P33 synthetic fall and attended-fire clips generated (Veo, quota)

- **What changed:** `tools/clipgen/generate.py` generates clips with Vertex AI Veo (`veo-3.1-fast-generate-001`) on the quota project through a separate gcloud configuration `hearthguard-quota`. Three falls and two attended fires (fireplace primary, candle variant) are in P04's `assets/.cache/owner/`, and P04's branch now builds and licenses `demo/fall.mp4` and `demo/fire-attended.mp4` as synthetic. Harness copies `gen-*` are in `tools/harness/clips/visual/`. Scores: person-fallen 3/3 in the cloud and on Nano; attended fire 2/2 cloud, 1/2 Nano (candle flame missed), person present in every attended frame.
- **Blockers:** none. Lesson: "security camera footage" in a Veo prompt adds a camcorder HUD with text; say "static wide shot from a fixed tripod".
- **Next:** the owner films `cat-counter`, then `/pick P04` closes P04 and unblocks P14. Veo clips are 8 s; P04 lengthens them.
- **Owner owes:** run nothing on the quota after Mon 2026-11-23 midnight PT (billed). The `hearthguard-quota` gcloud configuration holds the lab account's login; delete it after the sprint (`gcloud config configurations delete hearthguard-quota`, `gcloud auth revoke <lab account>`).

## 2026-11-21: P36 away digest and Ask-your-home done (PREFER_ON_DEVICE)

- **What changed:** the hub has a "While you were away" card (since the hub was last seen, at most 24 h) and an Ask box. Both read event text only through `PREFER_ON_DEVICE` and show "On-device · Gemini Nano" or "Cloud · Gemini" from the SDK's `inferenceSource`; `?nano=off` forces the cloud. Answers are counted in the hybrid strip. Code does all counting and names false alarms apart from real events; the log is trimmed to about 6k tokens. Verified live on Nano and in the cloud: digest and four questions correct. 1061 tests pass.
- **Reusable for P14 / P37:** `web/src/inference/text/fixtures.ts` `demoEvents(now)` is a demo-shaped event log P14 can seed; `createTextAssistant` is the `PREFER_ON_DEVICE` text runner P37's rule writer can use. Emulator seed: `node --experimental-strip-types web/scripts/seed-digest.mts --hid <uid>`.
- **Blockers:** none. Lesson: a worktree's dev server needs `web/.env.local` (gitignored App Check debug token) copied from the main checkout, or every cloud AI call fails App Check with 403.
- **Next:** P37 (plain-English rule writer) is unblocked.
- **Owner owes:** nothing. Deferred minors from the final review are in P36's Log if a polish pass is wanted.

## 2026-11-21: P37 plain-English rule writer done (PREFER_ON_DEVICE, JSON)
- **What changed:** the New rule form has "Describe it in your own words" → **Write it for me**. Nano (or the cloud as fallback) returns a JSON draft and the form shows it for review, labelled "Drafted on this laptop / in the cloud". `createTextAssistant.ask(prompt, { json })` now supports JSON output on both paths. Verified live on Nano, in the cloud, and in the hub UI on the emulators. 1096 tests pass.
- **Reusable:**
  - JSON mode on the text assistant, for any structured `PREFER_ON_DEVICE` text task.
  - `web/src/ui/hub/rules/writeRule.ts` shows the pattern for turning model output into a rule: the model names rooms, code maps them to ids, repairs come with notes, and bad drafts are rejected.
- **Lessons:**
  - Nano follows prompt rules loosely. It copied the prompt's example for gibberish, ignored "bark if…", and listed every room. Read requests from the owner's own words in code, and add an explicit `understood` field to the schema.
  - In a worktree, a `web/node_modules` symlink to the main checkout's shows as untracked, because `node_modules/` in .gitignore doesn't match a symlink. Don't `git add -A` in `web/`.
- **When P35 lands:** add `speak` to the rule writer's allowed actions, both in the prompt and in the `RULE_DRAFT_JSON_SCHEMA` / cloud schema enums.
- **Owner owes:** nothing. The deferred minors are in P37's Log.
## 2026-11-21: P35 spoken alerts and the `speak` action done

- **What changed:** rules can `speak(text, on: …)` (1–120 characters) on the detecting device, the hub or all devices; critical alerts are read aloud on the hub before the siren (switch on the hub, on by default); the alerts view has **Read aloud**. TTS is `gemini-3.1-flash-tts-preview` through Firebase AI Logic, cached per phrase (memory + IndexedDB), so repeats cost nothing. Phones receive the WAV over the WebRTC `cmd` channel, once per phrase. See `web/src/voice/README.md`.
- **Blockers:** none. The `speak` action is in `firestore.rules`, which reaches production with the next item that deploys (`hosted:firebase`).
- **Next:** P34 (fall voice check-in) can reuse `voice/` for its spoken prompt if useful. Old phones work as nodes: a Galaxy A7 on Chrome 101 paired and spoke.
- **Owner owes:** nothing for P35. Deferred minors are listed in the P35 Log.

## 2026-11-21: P39 design direction and UI skills done

- **What changed:** the redesign has a direction: **Lamplight, "Reading lamp"** (walnut dark + lamp amber, Literata + Atkinson Hyperlegible Next, a lantern mark, the "path of light" hybrid strip, alerts as the only loud thing). Everything P40-P43 need is in `docs/design/brief.md`; mockups and screenshots are in `docs/design/directions/`. Four design skills install with `./scripts/install-design-skills.sh` (gitignored copies, pinned SHAs, verdicts in `.claude/skills/README.md`); a WCAG checker is `scripts/contrast-check.mjs`.
- **Decisions (owner):** homely; Lamplight; Reading lamp; the hub is always dark (phones follow the system).
- **Blockers:** none.
- **Next:** P40 (tokens, fonts, mark, icons, motion primitives, first screen). Run the installer first in its worktree: skills are not committed.
- **Lessons:**
  - Impeccable's skill shells out to a downloaded native engine with network pings; only its written guidance is installed. Use its `reference/*.md` directly and Playwright for screenshots.
  - The brainstorm companion serves `/files/<name>` from its content folder only (basename, no subfolders); fonts and images must sit at the top level.
  - Worktree-isolated sessions refuse shell commands containing "git" in URLs (githubusercontent) or compound pipelines; put such commands in a scratchpad script.
- **Owner owes:** nothing for P39.

## 2026-11-21: P40 visual system v2 and first screen done

- **What changed:** the Lamplight system is live in `web/src/styles.css` and the shell. That covers the brief §2 palette in both themes, Literata + Atkinson Next self-hosted (`web/public/fonts`, `scripts/subset-fonts.py`), the lantern mark, favicon and app icons (`scripts/make-icons.py`), motion primitives (`.awake`, `.glow-static`, `.alarm-pulse`, a reduced-motion block), and a restyled header, sign-in and mode picker. The hub is always dark through `useHubTheme` (`data-theme="dark"` on `<html>` while on `/hub`). Screenshots: `docs/design/p40/`.
- **For P41/P42:** put `.awake` on the one live tile and `.alarm-pulse` on a new alarm tile. Both draw inside the host, so `overflow: hidden` is fine. Use `--crit-text` for critical text and `--crit-line` for rings; `--crit` is a fill only (`tokens.test.ts` fails otherwise). New tokens: `--soft`, `--accent-line`, `--flame`, `--device-bg`, `--cloud-bg`, `--crit-*`, `--glow`, `--glow-line`, `--t-2xl`, `--r-lg`, `--dur-fast`, `--dur`, `--ease-out`, `--font-serif`, `--font-sans`; use `.tabular` for numbers that change. `h1`/`h2` are now Literata 600 everywhere, hub `h2`s included.
- **For P14:** pass `demo={{ label: "Try the demo", onClick, busy }}` to `SignIn` (the no-login path) or `ModePicker`. `FirstScreenFooter` renders nothing without it.
- **Blockers:** none.
- **Next:** P41 and P42 (now unblocked). P43 should pick up P40's deferred minors (listed in the item Log).
- **Lessons:**
  - `docs/design/mark.svg` had `--` inside an XML comment, which is invalid XML, and strict parsers (cairosvg) reject it. Keep CSS custom-property names out of SVG comments.
  - Worktree-isolated sessions refuse compound shell commands that touch git or files through a computed `cd`. Run `git -C <worktree>` commands one at a time, and use Edit for multi-line file changes.
  - Playwright screenshots: install `playwright@1.57.0` in the scratchpad and point `executablePath` at `~/.cache/ms-playwright/chromium-1255`. Guest sign-in works against the emulators once `web/.env.local` is symlinked from the main checkout.
- **Owner owes:** nothing for P40.

## 2026-11-21: P42 phone screens redesign done

- **What changed:** the phone screens are in the Lamplight look. A critical alert opens with the full-width red block from brief §7 and an escalation countdown naming the backup contact ("If nobody answers, Dana gets this alert in 0:42."). The feed keeps red for unanswered critical rows only. The camera node shows the room as its heading and breathes only while live. Household and join are panel cards. Screenshots, including Pixel 7a ones: `docs/design/p42/`.
- **For P43:** the deferred minors are in the P42 Log. `web/src/ui/alerts/escalation.ts` mirrors the backend's escalation conditions (`willEscalate`, the 1 h window); if `functions/src/notify.ts` or `escalate.ts` change, change it too.
- **New work:** `notifyEvent` stamps `escalatedAt` when no device was reached, so the phone can say "Sent to Dana" when nothing arrived. Stamp a separate field (or skip the stamp) on no-devices, and show "Couldn't reach Dana".
- **Blockers:** none.
- **Next:** P43 (audit and polish) once P41 lands.
- **Lessons:**
  - For screenshots without seeding the emulators: a scratchpad Vite config can alias `firebase/app` and `household/useHousehold` to stubs and render the real screens with injected deps. Build it (`vite build`) before opening it on a phone: the dev server's hundreds of modules stall over Wi-Fi.
  - Pixel 7a over wireless adb: `am start -a android.intent.action.VIEW -d <url> com.android.chrome`, `cmd uimode night yes|no` for the theme, `exec-out screencap -p`. uiautomator cannot see inside Chrome's page; tap by coordinates.
- **Owner owes:** nothing for P42.

## 2026-11-21: P41 hub redesign ("night watch") done

- **What changed:** the hub follows the Lamplight brief: hub bar, the path of light across the top, tiles beside a 30rem side column (digest + Ask above events that scroll inside). Where-badges ("On this laptop" / "Cloud confirmed") on tiles and timeline via `web/src/ui/hub/where.ts`; one breathing tile via `awake.ts` (held ≥ 6 s, never the alarm tile); alarm tile = red ring + two pulses. Visual only; the one new prop is `SourceTile.awake`. Screenshots: `docs/design/p41/` (dark only: the hub is always dark).
- **For P43:** deferred minors are in the P41 Log (side-column spill at 1280×800, pool overflow < 680 px, badge tooltip, Details target, digest copy, placeholder ellipsis, `translate="no"`). Shared `.sev` is still uppercase outside the rules drawer (phone screens, P42).
- **For P19 (video):** `?fakeRouter=1` on a dev build plus 4–6 video-file sources gives a full 1920×1080 hub shot; the Playwright recipe is P40's plus `--use-fake-device-for-media-stream`.
- **Blockers:** none.
- **Next:** P42 (phone screens), then P43. New follow-up: alarm tile can say "Nothing to report" while its alert is open (tileVerdict ordering), worth an item before the video.
- **Lessons:** a `<video>` with `height: 100%` inside an `aspect-ratio` box takes its own size; put it `position: absolute; inset: 0`. Shared `.badge` from styles.css beats same-specificity hub rules; use `.badge.where-badge`.
- **Owner owes:** nothing for P41.

## 2026-11-21: P34 fall voice check-in done

- **What changed:** after a confirmed fall, the device whose camera saw it (the hub, or a phone node via a `check-in` command) speaks "Are you OK?", records 10 s, and has cloud Gemini (Firebase AI Logic `generateContent`, with App Check) classify the reply as `ok` / `needs-help` / `no-answer`. The event gets `checkin`, set once by a primary; `onEventWritten` escalates at once on `needs-help` or `no-answer`, and `ok` stops escalation. Verified live on the hub camera and a Galaxy A7 node: escalation lands 0.0 to 0.1 s after the check-in write, about 17 s after the fall.
- **Live API dropped:** `@firebase/ai` 3.1.0 sends no App Check token on the Live WebSocket (firebase-js-sdk #10018), so the submission must not claim the Live API.
- **Old phones as nodes:** a second mic capture can be silent while the camera stream holds the mic (Galaxy A7, Chrome 101), so the check-in also records a clone of the live mic track. `web/src/polyfills.ts` adds `AbortSignal.any` for Chrome < 116 (Firebase AI Logic needs it).
- **For P19 (video):** `?debug=actions` on the hub has "Simulate a fall" per source; the alert view shows the check-in line.
- **For P49 (voice eval):** the classifier treats unclear audio as `needs-help`: a noisy room gave "shiamo te" → `needs-help`. Worth cases for far, quiet and non-English replies.
- **New work:** Google sign-in fails on phones whose Chrome is signed in to another account: Chrome turns the OAuth popup into its own account settings (`accounts.google.com` answers 204, the request is aborted). A phone node can't join then. Options: `signInWithRedirect` on mobile, or a "Use an incognito tab" hint after the popup fails.
- **Blockers:** none.
- **Next:** P43 (audit), P49 (voice eval) is unblocked.
- **Lessons:**
  - Testing a check-in, the phone's own speaker can't answer it on the live-track path: echo cancellation removes its own output. Use a person or a second device.
  - With the emulators, sign a page in without the popup: `GoogleAuthProvider.credential(JSON.stringify({sub, email}))` + `signInWithCredential`, importing the app's `auth` from `/src/firebase/app.ts` and `firebase/auth` from the Vite deps URL the page already loaded (same module instance). Works on a phone over Chrome DevTools (`adb forward tcp:9333 localabstract:chrome_devtools_remote`).
- **Owner owes:** OK to redeploy hosting with the two Galaxy fixes (the live site has the merged branch without them).

## 2026-11-21: P46 cost/quality sweep round 2 done

- **What changed:**
  - **Harness sweep mode** (`tools/harness`): runs a list of configs back to back and saves every record. It reports precision/recall per rule in two columns ("cloud alone" and "app"), real tokens, $ per call and $ per correct verdict. A keep / ask / drop verdict against a base config applies the owner's keep rule. The harness also does offline cheap-then-better handoff, per-rule report, and a dev-only `POST /save` to `docs/evidence/runs/`.
  - **Harness audio now matches the app:** 16 kHz mono WAV, the app's `TriggerEngine` run over the clip, and the trigger window.
  - **App:** the cloud visual check sends 1 frame for fire and stove and 5 for falls and custom rules (`cloudFramesFor`). The router counts only the frames sent.
  - **Also added:** a `thinking` override for the verifier, and prompt v6 ("source" first). v6 is not the default.
  - **Report:** `docs/evidence/accuracy.md`.
- **Results** (flash-lite v5, app column, P/R; full tables in the P46 Log):

  | | smoke | baby | glass | help | visual | $/call (visual · audio) |
  |---|---|---|---|---|---|---|
  | live (4 s + 1 s, 5 frames) | 100/75 | 100/63 | 50/60 | 79/63 | 100/100 | $0.0010 · $0.00081 |
  | shipped now (1 frame fire/stove) | same | same | same | same | 100/100 | $0.00055 · $0.00081 |
  | after follow-up (2 s + 3 s) | 100/97 | 100/94 | 95/45 | 81/66 | – | – · $0.00081 |

- **Findings for other items:**
  - **P32 overstated audio accuracy:** it sent whole clips, but the app's window held only ~1 s of the event.
  - **The beep-pattern gate already removes every cloud smoke false alarm** (microwave, kettle, piano). P47's pre-filter is about recall and speed, not false alarms.
  - **No price lever except frame count:** JPEG size, thinking level and audio length change nothing. On flash-lite, the prompt and the reply make up the price.
  - **Tried and not worth it:** prompt v6, example sounds, `gemini-3.8-flash`, and cheap-then-better handoff. flash-lite's mistakes are confident, so a handoff is never triggered where it would help.
  - **flash-lite is not repeatable at temperature 0:** with 4–5 positives per audio rule, compare only pooled repeats.
- **Blockers:** none.
- **New work:** move the audio clip window to 2 s before + 3 s after the trigger (`web/src/triggers/defaults.ts` `clipBeforeMs` 2000, `clipAfterMs` 3000), after P47 merges, and re-run the harness. Also add more glass and help positives: P45's generator.
- **Gotchas:**
  - Harness: keep the tab visible.
  - While Nano runs, Chrome can fail to load some videos ("video never loaded"). Those clips are now errors instead of ending the run.
  - Editing any harness or imported app file hot-reloads the page and kills a running sweep.
  - The quota guard refuses calls after Mon 2026-11-23 23:59 PT.
- **Next:** the audio-window follow-up (after P47); P18 and the Devpost text can quote `docs/evidence/accuracy.md`.
- **Owner owes:** nothing for P46. The hosting deploy with the 1-frame change is approved and done at merge; see the check below.
- **Verified live (2026-11-21):** P46 merged into master (`8451c1a`, web 1287 passed and harness 107 passed on the merged tree). Hosting only was deployed to `hearthguard-2026`. The live bundle `assets/index-CqAyquSo.js` is the same file as the merged build and contains `cloudFramesFor` (one frame for unattended-fire, fire-attended and stove-left-on, else 5). Remote Config was not touched (`gemini-3.5-flash-lite`, prompt v5).

## 2026-11-21: P47 beep-pattern filter done

- **What changed:** `detectAlarmPattern(pcm, rate)` in `web/src/triggers/beeps.ts`. Stress tests in `alarmStress.test.ts`: real alarms made distant (gain, pink noise, echo) keep T3; synthetic appliance beeps show no pattern. Tuning: `beepBandRatio` 0.6→0.5 and T3 beep length ≤1000 ms. The harness side (filtered "app" column) had already come with P46.
- **Verified:** across the P46 sweep, every smoke-alarm positive carried T3 and no negative did. The filter loses no real alarm and removes every cloud smoke false alarm.
- **Known limits (kept as tests):** a timer that copies T3 exactly passes. `smoke-alarm-real-1` with echo gives only one cycle in 6 s.
- **Blockers:** none. **Next:** P55 (audio window 2 s + 3 s) is unblocked. When P45 merges, its new clips are picked up by `alarmStress.test.ts` automatically (it reads the manifest).
- **Owner owes:** nothing.

## 2026-11-21: P49 voice eval (check-in classifier and TTS voice) done

- **What changed:** `tools/voiceeval` page (quota only) with 50 generated, labelled check-in replies; the check-in prompt (`web/src/checkin/cloudCheckin.ts`) is now v2: ok only for an English reply from a person in the room, other languages are needs-help, TV/radio voices are no-answer, never guess words. Results in `tools/voiceeval/README.md` and `results/`.
- **Key numbers:** shipped flash-lite + v2: tune 87% outcome / 92% action / 83% fine kept / $0.0002 per check-in; holdout 75% / 83% / 3 of 4.
- **Do not use gemini-3.8-flash for the check-in:** it "heard" "I'm fine" in pure silence.
- **Known limit (owner accepted):** a TV saying exactly "I'm fine, I don't need help", with nobody answering, comes back ok. Neither model separates it, and neither does a person/device field. The primary contact is still pushed at the fall.
- **TTS:** Kore stays. All 6 voices scored 99–100% clear through room noise; $0.0018 per phrase.
- **For P19 (video) / P18 (README):** the honest claim is "an eval of 50 synthetic replies; it fails safe on unclear audio and other languages".
- **Lessons:**
  - In a burst, limited-use App Check tokens hit the token exchange's 429. An eval page should use cached tokens.
  - A Vite edit reloads the page and kills an in-browser batch, so don't edit page files while a run is going.
  - Gemini TTS blocks some "(sobbing)" stage text (SAFETY); a style line like "Say while crying" works instead.
- **Next (optional, not queued):** speak the check-in question with Gemini TTS instead of `speechSynthesis`; real recorded replies (the owner's voice, a real TV) to confirm the synthetic numbers.
- **Blockers:** none. **Owner owes:** OK to redeploy hosting so the v2 check-in prompt goes live on `hearthguard-2026`.

## 2026-11-22 — P51 generated media (done)

- `assets/generated/` holds 12 synthetic b-roll clips (Veo) and 6 instrumental music beds (Lyria 2) for the demo video, with `prompts.json` and `LICENSES.md` (each file "Synthetic (generated)", with its model id and date). Generator: `tools/mediagen/` (refuses quota calls after 2026-11-23 23:59 PT).
- The UI gets no generated images: brief §1 has empty states use drawn SVG. There's no voiceover: P19 has no script yet.
- Next: P19 cuts the video with these as b-roll and music. The real friend's-house opening and the real cat footage stay real.
- Owner still owes: the author email in commit history before the repo goes public (existing note). Optional: a listen-through of the 6 music beds to choose the one used in the edit.

## 2026-11-22: P55 audio clip window 2 s + 3 s done

- **What changed:** the hub's audio clip is now [trigger − 2 s, trigger + 3 s] (was − 4 s / + 1 s). `web/src/triggers/defaults.ts` holds the window; `web/src/inference/router/audio.ts` and the harness `LIVE_CONFIG` derive from it. Audio alerts reach the cloud ~2 s later, at the same price.
- **Smoke-alarm hold:** unchanged acceptance (pattern within 6 s of the trigger). The cloud verdict now lands ~trigger + 5 s.
- **Verified:** quota run (3 repeats): app smoke 100/83, baby 100/100, glass 83/67, help 78/58. Remaining misses: `smoke-alarm-t3-noisy` (pattern heard; model says "microwave timer" in 2 of 3), `glass-break-3`, `help-shout-2`, `distress-scream`; false glass alarm on `children-playing` (2 of 3).
- **Deferred minors (from the final review):** the router always says the clip is ~5 s, even when `dispose()` or an event in the first 2 s gives a shorter one; `accuracy.md`'s opening line still says "Measured 2026-11-21 (P46)" (a footnote explains the P55 audio rows); `tools/harness/src/audioWindow.ts` overrides only `clipBeforeMs` on its engine (harmless).
- **Gotcha:** editing `tools/harness/index.html` while a sweep runs makes Vite reload the page and kills the sweep.
- **Blockers:** none. **Next:** the remaining audio misses are model misses on shouted help, screams and one bottle smash; P45's larger eval set would show whether they hold.
- **Owner owes:** nothing for P55.
- **Verified live (2026-11-22):** P55 merged into master (`96a0054`, web 1358 passed and harness 108 passed on master). Hosting only was deployed to `hearthguard-2026` (owner approved; it also took P49's v2 check-in prompt live, as P49 asked). The live bundle `assets/index-YiMP5xqN.js` is byte-identical to the merged build and contains `clipBeforeMs:2e3,clipAfterMs:3e3`; P49's prompt text is in the live assets. The hosted hub loads (Nano ready). Not exercised: a live audio trigger on the hosted hub (would need a sound played at the laptop mic). Remote Config not touched.

## 2026-11-22: P48 text assistants eval (digest, Ask, rule writer) done

- **What changed:** `tools/texteval` page (quota, port 5181) grades the rule writer (48 cases) and digest/Ask (23 cases, Gemini judge) on Nano and cloud models through the app's real prompts and `parseRuleDraft`. Fixes: no greetings and no trailing "the log covers…" (prompt + `tidyAnswer`), "nothing was detected" for empty rooms/windows in Ask, rule-writer repairs for sound commands, stated cooldowns, backup contacts and non-rules.
- **Key numbers (after):** gemini-3.5-flash-lite (shipped) rules 47/48, digest/Ask 23/23, $0.0002–0.0004 per answer, 0.9 s. Nano rules 89/96, digest/Ask 25/46. 3.8-flash no better, 4–19× dearer, 7× slower.
- **Decision:** keep gemini-3.5-flash-lite for text; no `text_model_name` key. gemini-2.5-flash-lite is retired (404) on Firebase AI Logic.
- **Known limit:** Nano's digest/Ask (54%): long answers and invented dates. Since PREFER_ON_DEVICE uses Nano when it is there, judges with Nano see the weaker answers.
- **For P19 / P18:** honest claim: "71 graded cases; the cloud fallback passes 70 of 71".
- **Lessons:** a check every model fails (a08/a10) is a prompt bug, not a model one; a long in-page run should save partial results through the dev server.
- **Next (optional, not queued):** for digest/Ask, run the fixed checks on Nano's answer and fall back to the cloud when they fail (length, markdown), or prefer the cloud for the digest.
- **Blockers:** none. **Owner owes:** OK to redeploy hosting so the prompt and parser fixes go live on `hearthguard-2026`.
- **Verified live (2026-11-22):** hosting redeployed from master `5e8d2c5` with the owner's OK; the live bundle has the new Ask prompt ("nothing was detected"). Owner owes nothing more for P48.

## 2026-11-22 — Generated assets folder and Drive upload (owner rule)

- **Rule (owner):** every AI-generated asset from any item goes in `assets/generated/<item id>/` with a `LICENSES.md` (now a standing constraint in the README). P51's files moved to `assets/generated/P51/` (`tools/mediagen/keep.py` writes there). P33's five Veo clips were copied to `assets/generated/P33/`; the harness keeps its own copies in `tools/harness/clips/visual/`.
- **Upload:** `tools/drive-upload/` has a systemd user timer that runs `rclone copy` of the main checkout's `assets/generated/` to the owner's Google Drive ("Hearthguard generated assets") every two hours, catching up after the laptop is off and never deleting anything on Drive. The owner chose rclone over Chrome automation, which would run only while one Claude session stayed open.
- **Owner owes:** `sudo apt install -y rclone`, `rclone config create hearthguard-drive drive scope drive.file` (browser sign-in), then `bash tools/drive-upload/install.sh`.

## 2026-11-22: P50 judge-session cost model and caps done

- **What changed:** a cost ledger for every cloud model call (`web/src/inference/cost/`, `hearthguardCost.summary()` in the console, `?costlog=1`). One daily cap per browser now covers every cloud call (router, text assistants, check-in, TTS), with limits and a `cloud_enabled` kill switch in Remote Config, re-read every 15 minutes. Evidence: `docs/evidence/cost.md`.
- **Key numbers (quota build):** judge session $0.016 with Nano, $0.020 without (1.5 min); a forgotten demo tab is stopped by the browser cap (about $0.65/day); a Nano home with no events costs $0.
- **Set on `hearthguard-2026`:** Remote Config 800 calls / 300 frames per browser; AI Logic 50 requests/min per user (all regions); Gemini API flash-lite 10,000 requests/day; budget alert at 25/50/90/100% of ₪30. All read back.
- **Lessons:**
  - Looping demo audio is the main cost: every trigger is a cloud call, even while the rule's cooldown will drop the event.
  - One spoken alert (TTS) costs about as much as four audio checks; phrases are cached per text.
  - Cloud vision has its own call path (`cloudVisionRunner` in `deviceModel.ts`), separate from the verifier.
  - The Cloud console lists the AI Logic per-user limit once per region (43 rows); the `(default)` row does not apply.
- **Blockers:** none.
- **Next:** deploy master's hosting to `hearthguard-2026` so the new caps and kill switch go live; queue the new work below.
- **New work:** skip the audio cloud check while every matching rule is in cooldown (P55's area: `web/src/inference/router/audio.ts`); camera tiles at the cap say "Cloud didn't answer" instead of naming the limit; a separate "Cloud AI is paused" message for `cloud_enabled=false`.
- **Owner owes:** nothing (the hosting deploy below was approved on 2026-11-22).
- **Verified live (2026-11-22):** master `cd98c86` (includes P50) built and deployed, hosting only, to `hearthguard-2026`. The live page serves `assets/index-CUWkJ76b.js`, byte-identical to the build, which contains the cost ledger and the `cloud_daily_calls` / `cloud_enabled` Remote Config keys (published earlier: 800 / 300 / true). The App Check debug token is not in the production bundle (set only under `import.meta.env.DEV`).

## 2026-11-22 — P57 Audio cloud check respects cooldown (done)

- **What changed:** a looping sound on a mic no longer calls the cloud while its audio rule is cooling down there: cooling rules are left out of `classifyAudio`, and if all cool there is no call and no cap slot used. Rules not cooling are still asked; the smoke-alarm pattern hold is unchanged. The hub tile keeps its last verdict when an audio check left a cooling rule out and matched nothing (`heldRuleIds` on audio decisions, `web/src/ui/hub/verdict.ts`).
- **Effect on cost (P50):** a looping demo sound costs one audio call per rule per cooldown window (300 s for smoke/baby builtins) instead of about 6 a minute.
- **Blockers:** none. Live `hearthguardCost.summary()` hub check not run (owner chose to close on tests).
- **Next:** none required; the change reaches judges with the next hosting deploy of master.
- **Owner owes:** nothing.

## 2026-11-22 — P52 Say when escalation reached nobody (done)

- **What changed:** escalation now records `escalationResult` (`sent`, `no-devices`, or `failed` when the sweep gives up) next to `escalatedAt`. The alert detail says "Couldn't reach Dana…" instead of "Sent to Dana at…" when no backup phone had alerts on, and stops showing "Sending…" after a give-up. The sweep still never resends. Rules allow the field (Admin only).
- **Deployed:** functions and Firestore rules on `hearthguard-2026`. Hosting not deployed from the worktree (no env files); the phone copy goes live with the next hosting deploy of master.
- **Blockers:** none.
- **Next / new work (queued as P59, P60, P61):** (1) the away digest (`web/src/inference/text/compact.ts`) still says "escalated to backup contacts" when nobody was reached. Fix it after P56, which holds that area. (2) Partial success (one of several backups reached) still reads as sent to all of them; needs per-recipient results.
- **Owner owes:** a hosting deploy of master after merge (or copy `web/.env*.local` into the worktree to deploy from there).

## 2026-11-22: P56 grounded digest and Ask (Nano picks, the app writes) done

- **What changed:** the digest and Ask-your-home keep `PREFER_ON_DEVICE`, but the model only picks numbered log lines (JSON); the app writes every count, room, time and status from the event data. An unreadable pick is retried once in the cloud and labelled Cloud. No real events → written from the log, no model call. The hybrid strip counts one answer per shown answer.
- **Key numbers:** Nano 22 and 23 of 23 per repeat (was 25/46 with prose prompts), 1 cloud retry in 46, p50 1.1 s; gemini-3.5-flash-lite 23/23. No wrong facts after the change.
- **For P19 / P18 (video, README):** pitch line: *the on-device model never states a fact, it points at the record.* Honest claim: "on Gemini Nano, 45 of 46 graded digest and Ask answers pass; counts, rooms and statuses are always written from the event log".
- **Lessons:** when a small model gets facts wrong, make it choose, not write; a check every model fails is a wording problem in the app or prompt, not a model one.
- **Deferred minors:** listed in P56's Log (trimmed-log "nothing detected", false-alarm wording).
- **Blockers:** none. **Owner owes:** OK to redeploy hosting so the grounded digest and Ask go live on `hearthguard-2026`.
- **Verified live (2026-11-22):** master `cc43c92` (P56 merged with P50) deployed, hosting only, to `hearthguard-2026` with the owner's OK; the live bundle has the pick prompt and the "On-device · from the log" label. Owner owes nothing more for P56.

## 2026-11-22: P58 clear messages at the cloud cap and when paused (done)

- **What changed:**
  - **Two stop kinds.** Cloud AI stops for two reasons, the daily limit or the owner's `cloud_enabled=false` pause, and every message now names which one (`cap.ts`: `cloudStop`, `STOP_REASON`, `CapReachedError(kind)`).
  - **Text features.** Ask, the digest and the rule writer say "Daily cloud limit reached on this laptop. It resets at midnight." or "Cloud AI is paused by the owner." The "Try again tomorrow" text is gone.
  - **Tiles.** "Cloud limit reached / Cloud AI paused, alert sent on-device" (or "…, sound/camera not checked").
  - **Hub banner.** A new banner names the stop and when it ends, and covers the 300-frame cloud-vision limit.
- **Blockers:** none. Not deployed: it reaches `hearthguard-2026` with the next hosting deploy of master.
- **Possible follow-ups (not queued):**
  - The timeline's "cloud didn't answer, alert sent anyway" still shows for a capped or paused confirm, because the event doc has no reason field and fixing it needs `firestore.rules`.
  - The confirm badge label "Cloud didn't answer" sits beside the limit text.
- **Owner owes:** a hosting deploy of master after merge, when convenient.

## 2026-11-22: P59 digest says when escalation reached nobody (done)

- **What changed:** the away digest and Ask-your-home read P52's `escalationResult`. `no-devices` and `failed` now read "couldn't reach backup contacts" and are no longer counted as escalated. The digest's first sentence adds "; N alert(s) couldn't reach your backup contacts." Events from before P52 keep "escalated to backup contacts". One helper, `escalationOutcome` (`web/src/inference/text/compact.ts`), decides this.
- **Tests:** web 1477 passed (1 expected fail), build OK, texteval 62 passed (offline).
- **Next:** P60 (results for each backup contact) would let the digest say who was reached. A small follow-up could tell "no backup contacts at all" apart from "backups had alerts off" (the backend writes `no-devices` for both).
- **Blockers:** none. **Owner owes:** OK to redeploy hosting when convenient, so the new digest wording goes live on `hearthguard-2026`.

## 2026-11-22: P61 Say when the first alert reached no phone (done)

- **What changed:** the primary push now records `notifyResult: "sent" | "no-devices"` next to `notifiedAt` (P52's pattern). The alert detail, the alert feed and a new hub banner say when no phone got an alert. Rules and functions deployed to `hearthguard-2026`.
- **For P19 / P18 (video, README):** honest claim: "if no phone has alerts on, the hub and the alert say so; Hearthguard never pretends someone was told".
- **Blockers:** none. **Owner owes:** a hosting deploy of master after merge so the new messages go live; whether "No phone got the last alert" should change when a later alert did reach a phone (deferred minor).
- **Next:** P60 (per-recipient escalation) touches the same `notify.ts` and alerts UI; reuse `reachedNoPhone` and the result-field pattern. P58 will merge next to `NoPhoneBanner` in `HubScreen`'s banner list: keep both.


## 2026-11-22: Hosting deploy of master (P58, P59, P61 live)

- **Verified live:** master `276dc6f` deployed, hosting only, to `hearthguard-2026` with the owner's OK. The live bundle carries P61 ("No phone got the last alert", "No phone alerted"), P59 ("couldn't reach your backup contacts") and P58 ("Cloud AI is paused by the owner."). Functions and rules were already deployed by P61. Owner owes nothing more for P58, P59 or P61 deploys.

## 2026-11-22: P60 Per-recipient escalation outcome (done)

- **What changed:** backup alerts now record each backup contact's outcome on the event (`escalationRecipients`, keyed by uid). The alert detail names who got it and who didn't ("Sent to Dana at 5:03 PM. Couldn't reach Sam. Alerts aren't turned on on their phone."), and a backup contact sees their own outcome. P52's deferred minors are fixed. Rules and functions are deployed to `hearthguard-2026`, rules first.
- **For P19 / P18 (video, README):** honest claim: "when only some backups get the alert, Hearthguard names who was reached and who wasn't".
- **Blockers:** none. **Owner owes:** a hosting deploy of master after merge so the new wording goes live.
- **Next:** the away digest (`web/src/inference/text/compact.ts`) could use `escalationRecipients` to say who was reached (not queued). Deferred minors: the 50-entry rules cap with no member cap; names ordered by uid.

## 2026-11-22: P63 done (capped or paused fire check badge)

- **Changed:** a hub tile for a fire confirmation that the daily cloud cap or the owner's pause skipped now shows the "On this laptop" badge beside "Cloud limit reached / Cloud AI paused, alert sent on-device", instead of "Cloud didn't answer". A real cloud failure still shows "Cloud didn't answer". One branch in `decisionBadge` (`web/src/ui/hub/verdict.ts`).
- **Tests:** `npm --prefix web test` → 1526 passed, 1 expected fail; `tsc --noEmit` clean. Fresh reviewer: no critical or important findings.
- **Not live yet:** hub UI only; reaches `hearthguard-2026` with the next hosting deploy.
- **Next:** P62 makes the event timeline (and the no-router tile fallback) name the skip; until then the timeline row for the same alert still reads "Cloud didn't answer".
- **Owner owes:** nothing for P63. Optional polish (not queued): show the decision reason in HybridStrip's "Last 10 decisions" row.

## 2026-11-22: Hosting deploy of master (P60, P63 live)

- **Verified live:** master `c57e64f` deployed, hosting only, to `hearthguard-2026` with the owner's OK. Live bundle `index-B9spjN-y.js` matches the local build of `c57e64f` and carries P60 ("Couldn't reach …", `escalationRecipients`) and P63 (capped or paused fire confirm badged "On this laptop"). `/`, `/node`, `/alerts` return 200. P60's functions and rules were already deployed. Owner owes nothing more for P60 or P63 deploys.

## 2026-11-22: P64 Escalation recipients: cap and name order (done)

- **What changed:** an ack can no longer be blocked by a backend-written `escalationRecipients` map, however many backups a household has: the rules dropped the 50-entry cap (the field is backend-only, so the cap guarded nothing). The alert detail lists backups alphabetically by display name, unnamed last.
- **Tests:** functions 88/88, functions emulator 89/89, web 1539 passed + 1 expected fail, rules 165/165, build ok. Fresh reviewer: no critical or important findings.
- **Deploy:** Firestore rules only, to `hearthguard-2026`, after the merge into master. The UI ordering reaches users with the next hosting deploy.
- **Blockers:** none. **Owner owes:** OK for the rules deploy (and a later hosting deploy).
- **Deferred minors (not queued):** no explicit rules test for `escalationRecipients: null`; name order follows the viewer's locale for accented names.
- **Verified live (P64):** Firestore rules from master `df4ebe9` deployed to `hearthguard-2026` with the owner's OK ("Deploy complete!", rules compiled and released). The alphabetical name order goes live with the next hosting deploy.

## 2026-11-22: P66 done (decisions table says why the cloud was skipped)

- **What changed:** the hub's "Last 10 decisions" table now agrees with the tile: a fire confirm skipped at the daily cloud limit or while paused reads `on-device` + "Cloud limit reached" / "Cloud AI paused"; a capped vision or skipped sound check reads `not sent` + the same wording; real cloud failures still read `cloud · undecided`. Tile badge tooltips are plain sentences (`whereBadge().title`).
- **Tests:** `npm --prefix web test` 1556 passed + 1 expected fail; build ok.
- **Blockers:** none. Not deployed: hosting still serves `c57e64f`; P66 goes live with the next hosting deploy (owner's OK needed).
- **Next / optional:** `useActionRunner.test.tsx` "mutes the hub's own sources through the router when the hub plays" flaked once under the full parallel suite (passes alone). Worth a look if it recurs; not queued.
- **Owner owes:** OK for the next hosting deploy, whenever convenient.

## 2026-11-22: Hosting deploy of master (P64, P66 live)

- **Verified live:** master `44f1b5a` deployed, hosting only, to `hearthguard-2026` with the owner's OK ("go ahead with your recommendations"). Live bundle `index-B0fT7eOl.js` matches the local build and carries P66 ("not sent", "Checked by Gemini Nano on this laptop.") and P64's alphabetical backup order. `/`, `/node`, `/alerts` return 200. Owner owes nothing more for P64 or P66 deploys.

## 2026-11-22: P65 done (digest says which backups were reached)

- **What changed:** the away digest and Ask-your-home now read P60's per-recipient map. A partly reached escalation says "reached 1 of 2 backup contacts", is tallied as "Partly reached backup contacts", and the digest's first sentence adds "N alert(s) reached only some of your backup contacts". Count only: no names enter the Nano or cloud prompt (owner's choice). Pre-P60 events read as before.
- **Blockers:** none.
- **Next:** reaches phones with the next hosting deploy of master. Optional: a texteval Ask case on a 1-of-2 event if quota allows.
- **Owner owes:** nothing for P65.

## 2026-11-22: Hosting deploy of master (P65 live)

- **Verified live:** master `4e5ba9a` deployed, hosting only, to `hearthguard-2026` with the owner's OK. Live bundle `index-BcXUqOpW.js` matches the local build and carries P65 ("Partly reached backup contacts", "reached only some of your backup contacts"). `/`, `/node`, `/alerts` return 200. Owner owes nothing more for P65.

## 2026-11-22: P62 done (timeline names why the cloud was skipped)

- **What changed:** a capped or paused fire confirmation saves `cloudSkipped: "limit" | "paused"` on the event, and the event timeline says "on-device → cloud limit reached / cloud AI paused, alert sent anyway" with the "On this laptop" badge. A real cloud failure still says "cloud didn't answer". `firestore.rules` allow the field only in the primary's pending → confirmed write.
- **Tests:** web 1562 passed + 1 expected fail; rules 168/168; build ok. Fresh reviewer: no Critical/Important.
- **Deploy order matters:** Firestore rules first, then hosting. If hosting goes first, a capped write is denied and retried without the reason (alert still sent, timeline says "didn't answer").
- **Blockers:** none. **Owner owes:** OK for the rules deploy to `hearthguard-2026`, then a hosting deploy of master.
- **Deferred minors (not queued):** test for the denied-then-retried write; `failOpenEvent` doc comment; fallback text for an unknown value.

## 2026-11-22: Rules and hosting deploy of master (P62 live)

- **Verified live:** master `80468d5` deployed to `hearthguard-2026` with the owner's OK, Firestore rules first ("released rules firestore.rules"), then hosting. Live bundle `index-nPKUzrcr.js` matches the local build and carries P62 ("cloud limit reached"). `/`, `/node`, `/alerts` return 200. Owner owes nothing more for P62.

## 2026-11-22: P68 done (fail-open write hardening, P62 minors)

- **What changed:** a router test now covers a refused capped skip write: the existing outer catch retries it without the skip reason and still alerts once. The `failOpenEvent` doc comment covers cap and pause. The timeline reads "cloud skipped" for an unknown `cloudSkipped` value. `firestore.rules` refuse a cloud verdict and a non-null `cloudSkipped` in one write.
- **Deployed:** Firestore rules only, to `hearthguard-2026`, with the owner's OK. Hosting is unaffected (no visible change).
- **Tests:** web 1570 passed + 1 expected fail; rules 169/169; tsc clean. Fresh reviewer: no Critical/Important.
- **Blockers:** none. **Owner owes:** nothing for P68.
- **Deferred minors (not queued):** a `{ cloud }`-only write after a skip is still allowed (no client sends it); either guard the `cloud` branch with `resource.data.get("cloudSkipped", null) == null` or reword the rules header to "never in the same write".

## 2026-11-22: P68 follow-up (deferred minors fixed)

- **What changed:** `firestore.rules` also refuse a cloud verdict written after a skip reason, so an event never holds both. Two comment-only tidy-ups. Tests: web 1570 passed + 1 expected fail; rules 169/169. Rules redeployed to `hearthguard-2026` with the owner's OK. **Owner owes:** nothing.

## 2026-11-22: P67 done (text-eval cases for partial reach)

- **What changed:** texteval cases can set `escalationResult`/`escalationRecipients`; three partial-reach cases (d09 digest, d10 mixed digest, a16 Ask) with an offline guard that the app's own wording passes the ideal pick and fails a "none" or skip-the-partial-line pick. `compact.ts` computes reach once per event (`escalationReach`), wording unchanged.
- **Tests:** web 1569 passed + 1 expected fail; build ok; texteval 69/69. Live quota run 12/12 (nano ×2, 3.5-flash-lite, 3.8-flash).
- **Learned:** with grounded answers (P56) a digest's first sentence already names partial reach, so a mention check must use words only the picked line writes ("1 of 2") to test the model's pick.
- **Blockers:** none. **Owner owes:** nothing (no deploy: eval and pure refactor only).
- **Deferred minors (not queued):** derive texteval's `ESCALATION_RESULTS` from a shared constant; forwarding test with `escalated` omitted.

## 2026-11-22: P67 follow-up (deferred minors fixed)

- **What changed:** `ESCALATION_RESULTS` is exported from `web/src/rules/model.ts` (the type derives from it), and texteval validates against it; tests pin that the recipients map alone decides partial reach. Web 1571 passed + 1 expected fail; build ok; texteval 71/71. No deploy needed. **Owner owes:** nothing.

## 2026-11-22: P54 done (phone sign-in when Chrome holds another Google account)

- **What changed:** the hub's pairing QR now signs the phone in: a one-time code in the link's fragment (`#signin=…`, 10 min, single use, renewed every 2 min) is swapped by `redeemSignInCode` for a custom token. Works in a normal tab on any phone, whatever Google account its Chrome holds. `/signin` and the invite page show a hint when the Google popup closes or stalls 20 s.
- **Learned:** `signInWithRedirect` does not help: Chrome on Android (account consistency) intercepts `accounts.google.com` the same way in a full tab. Any fix must avoid Google's sign-in page. The Galaxy A7 (Android 8) camera doesn't read QR codes; open links there with `adb shell am start -a android.intent.action.VIEW -d '<url>' com.android.chrome`.
- **IAM:** `766983788223-compute@developer.gserviceaccount.com` has Service Account Token Creator on itself (needed by `createCustomToken`); `docs/firebase.md` Services.
- **Tests:** web 1604 passed + 1 expected fail; functions 102/102, emulator 96/96; rules 170/170. Deployed functions `createSignInCode`, `redeemSignInCode` and Hosting with the owner's OK.
- **Blockers:** none. **Owner owes:** nothing. The phone gets the owner's full session (owner's call, spec).
- **For P19/P38:** pairing a phone is now one scan with no Google sign-in on the phone; the hub QR says "Scanning this signs the phone in to your account."
- **Deferred minors (not queued):** `codeError` not cleared after a later sign-in/out; a slow redeem can show Loading up to 70 s (callable default timeout); clock skew/sleep can show an expired code briefly; a hub whose mint always fails retries every 60 s; QR shows the plain link for ~1 s before the code; the code can linger in Chrome history/clipboard (dead once redeemed); stale router hash; 5-open-codes cap with many QRs open; dev-only StrictMode drops the first redeem result.

## 2026-11-22: P54 follow-up (deferred minors fixed)

- **What changed:** a code error clears once someone signs in; the code redeem runs once per page load (safe under React StrictMode); both sign-in-code callables time out at 15 s (was the SDK's 70 s); the hub draws the pairing QR, link and Copy only once the first code is ready, re-mints when the tab wakes with a code a minute old or more, and backs off failed mints (60 s doubling, up to 10 min); open codes per user raised from 5 to 20 so several open QRs don't delete each other's codes.
- **Not fixed (by design):** Chrome may keep the original URL (with the code) in history; the code is dead once redeemed. The router's stale hash is unread.
- **Tests:** web 1609 passed + 1 expected fail; builds ok; functions 102/102, emulator 97/97. Deployed Hosting + `createSignInCode` to `hearthguard-2026` with the owner's OK. **Owner owes:** nothing.

## 2026-11-22: P45 done (eval set grown with reviewed generated hard cases)

- **What changed:** 102 owner-reviewed synthetic clips (Veo audio/video, Gemini TTS, Gemini stills) added to `tools/harness/clips/manifest.json` and `LICENSES.md`; the harness set is now 161 clips and every rule has at least 10 positives and 15 negatives (floor test on in `tools/harness/src/manifest.test.ts`). Owner reviewed all 127 generated clips (102 in, 9 spare variants, 4 wrong, 12 unusable).
- **Quota run** (flash-lite, v5, 1 repeat, $0.14): unattended-fire P92/R100, stove-left-on 100/100, person-fallen 91/91, baby-crying 100/93, call-for-help 100/93, **smoke-alarm 75/60** (app column 100/40), **glass-breaking 86/46**. The new hard audio (smoke alarm behind a door, under TV, faint; breaking tumbler, window, mirror, wine glass) is where the cloud verifier misses. Full table and miss list in P45's Log.
- **Learned:** the Pi review files (`~/hearthguard-review/queue.json`, `review.json`) are shared by P45 and P53, and `sync.sh gen` overwrites the Pi's `prompts.json` with the calling branch's, dropping the other item's batches from the page (verdicts survive, keyed by id). Filter by prompt source before applying a review. `sync.sh fetch` copies every kept clip on the Pi, other items' included.
- **Blockers:** none. **Owner owes:** nothing for P45.
- **Next:** P46 (cost/quality sweep) and P47 (beep filter) now have enough cases to compare on; glass-breaking and smoke-alarm recall are the first targets. The harness scores fire-attended only on fire clips, so its 38 negatives are unused (possible P46/P48 follow-up).
## 2026-11-22: P53 done (custom-rule eval beyond the home)

- **What changed:** 8 custom rules beyond the home (turtle-hatched, dangerous-waves, wildfire-smoke, animal-in-field, flooding, plants-wilting, chainsaw-forest, frogs-calling) with 448 generated clips in the harness (249 owner-kept, 199 trusted after a sample check), scored on the quota with gemini-3.5-flash-lite: visual rules 73-100 % precision, 79-100 % recall; audio rules weak on flash-lite (49-59 % precision), better on gemini-3.8-flash (72-76 %). Full table in P53's Log, ready for the README/Devpost accuracy section.
- **Learned:** the harness hides-tab bug (fixed on this branch) made a whole visual run error out silently; check the errors column before trusting a run. The Pi's review queue mixes P45 and P53 entries, so `apply_review.py` now ignores entries whose prompts live on another branch, and `--write` must not be run blind on a branch that is not the queue's owner (it pulls in the other item's clips).
- **Blockers:** none. The Pi loop keeps generating round 3 until Mon 2026-11-23 09:00 PT, then revokes its quota login; nothing more from it is needed for P53.
- **Next:** put the table in the README and Devpost accuracy section. Audio custom rules (frogs, chainsaw) over-fire on generic forest audio; a prompt or model change for custom audio rules is a candidate item.
- **Owner owes:** nothing for P53. `tools/clipgen/review/review.json` on this branch holds P45 verdicts too (copied from the Pi); if P45's branch conflicts on it, take the newer Pi copy.

## 2026-11-23: P43 done (design audit and polish pass)

- **What changed:** every audit, carried and critique finding is fixed or rejected with a reason (`docs/design/p43/findings.md`); generated SVG empty states, two painted illustrations and two quiet phone UI sounds shipped (brief §1 amended); hub is dark before first paint; Household Remove/Revoke have an 8 s Undo; `useHousehold` is live; rules editor guards unsaved changes. Hosting deployed to `hearthguard-2026`.
- **Tests:** web 1701 passed + 1 expected fail; build ok; mediagen 33 OK; contrast 57/57 PASS.
- **Learned:** on the quota project Gemini text models (`gemini-3.8-flash`) answer only on the **global** Vertex endpoint; `us-central1` and every `*-pro` id return 404; the image model 429s often when other jobs share the quota. A 3 min/screenshot Gemini critique is a useful second critic but most of its findings repeat the brief back or misread a screenshot: verify each one.
- **For P19 (video):** the look is frozen: first screen has the lamplit hallway; the empty hub shows the lantern picture; "Seen it" plays a soft chime on the phone (UI sounds switch at the foot of Alerts). Screenshots in `docs/design/p43/after/`.
- **Blockers:** none. **Owner owes:** nothing.
- **Deferred minors (not queued):** see the P43 item Log (svg banned-tag list, tile age window, escalation box reload, silent unmount commit, Undo focus, remote-edit dirty flag).

- 2026-11-23: the Sprint 2 quota (`fbailogic26vrt-3058`) ended Sun 2026-11-22 23:59 PT (Mon 00:00 PT), not Mon 23:59 PT; the lab account was revoked on the laptop and the Pi on 2026-11-23. The harness `QUOTA_ENDS_MS` now matches.

## 2026-11-23: P71 done (stream URL sources)

- **What changed:** Add source has one "Stream URL" field. RTSP, RTMP, HTTP-FLV, MJPEG and HLS without CORS go through the local go2rtc, registered at runtime over its WebSocket API (in memory, no YAML). HLS/MP4/WebM with CORS play directly in Chrome, even with go2rtc stopped. URLs stay in browser storage only; Firestore docs unchanged; no rules change or deploy. Test publishers: `tools/go2rtc/publish.sh [--rtmp]`, `tools/go2rtc/serve-hls.sh [--no-cors]`.
- **Learned:** go2rtc 1.9.15's `POST /api/webrtc` accepts only configured stream names (404 for a URL); `/api/ws` creates streams from a URL in memory; `PUT /api/streams` writes to the config file, so never use it with credentials. Chrome 158 plays HLS natively and `captureStream` works on it. The hosted https app reached `http://localhost:1984` with no prompt in the lab profile (it may have granted access before).
- **Tests:** web 1749 passed + 1 expected fail; tsc clean. Live: RTSP, RTMP and relayed HLS each fired cloud-confirmed fire; direct HLS with go2rtc stopped too; the start hint shows when go2rtc is down.
- **Blockers:** none. **Owner owes:** nothing.
- **Candidate follow-up:** go2rtc's `api.origin: "*"` (from P17) lets any page call go2rtc, which now holds pasted camera URLs while it runs; tighten the origin to the hub's origins, or document it. Deferred minors are in P71's Log.

## 2026-11-23: P73 done (go2rtc origin guard)

- **What changed:** `tools/go2rtc/run.sh` now starts go2rtc on an internal port (127.0.0.1:11984) behind `tools/go2rtc/guard.py` on 127.0.0.1:1984.
  - Only the hub's web origins may call it (dev 5173/5177, hosted `web.app`/`firebaseapp.com`, plus `GO2RTC_ALLOWED_ORIGINS`).
  - Other sites get 403, including Origin-less `<img>`/no-cors/link requests, caught by `Sec-Fetch-Site`.
  - DNS-rebinding names and `0.0.0.0` get 421.
  - Local tools with no Origin still pass. The hub's code is unchanged.
- **Learned:**
  - go2rtc 1.9.15's `api.origin` is all or nothing.
  - go2rtc GET endpoints (`/api/frame.jpeg?src=…`) create sources, including `exec:`, so blocking cross-origin fetches alone is not enough.
  - Chrome sends no Sec-Fetch-* to non-trustworthy origins, so a Host check is needed against DNS rebinding.
  - Chrome's local-network permission prompt appears for a public site calling localhost.
  - go2rtc's own page now opens by typed address or bookmark, not from links on other sites.
- **Tests:** guard 16/16; web 1749 passed + 1 expected fail. Live: dev and hosted hub OK through the guard; a foreign origin was refused on every path.
- **Blockers:** none. **Owner owes:** nothing. **Note:** anyone running go2rtc must now use `tools/go2rtc/run.sh` (or run `guard.py` beside go2rtc on Windows); the hub still calls `http://localhost:1984`.

## 2026-11-23: P72 done (bounding-box overlay)

- **What changed:**
  - Hub tiles have an opt-in **Show boxes** toggle (per source, in localStorage, off by default).
  - With it on, the cloud fire confirm and cloud-vision checks that already run also return Gemini `box_2d` boxes (rule things plus people). The tile draws them over the video with "cloud · N s ago".
  - With it off, prompts, schemas and call counts are unchanged, and tests check this.
  - Boxes never reach Firestore.
  - `web/src/noMlDeps.test.ts` fails on any detector library.
- **Learned:**
  - Gemini Nano (Chrome Prompt API) names things correctly but cannot place boxes (spike: off target or whole-frame), so boxes are cloud-only.
  - `gemini-3.5-flash-lite` boxes line up on the tree fire and the candle+person clip (`docs/evidence/p72/`).
- **Tests:** web 1803 passed + 1 expected fail; harness 124 passed. **Cost:** 2 billed calls.
- **Deferred minors** (from the final review):
  - Before the video size is known, boxes are placed by plain percentages, which ignores the cover crop.
  - A box decision can fall out of the 200-entry router log, and the caption then says "none yet".
  - The off-path tests compare the default against `{boxes:false}`, not a pinned pre-P72 snapshot.
  - The harness `/save-p72` middleware has no try/catch around the path decode and no body-size limit.
  - The toggle is in the tile actions, not the header.
  - The person-box colour is a literal, not a token.
- **Blockers:** none.
- **Owner owes:** nothing. Optional follow-ups: boxes in event snapshots and alerts (left out on purpose), and a cat clip if CC0 footage turns up.

## 2026-11-23: P74 done (boxes in event snapshots and alerts)

- **What changed:**
  - When a hub tile's **Show boxes** toggle is on, the cloud's boxes ride on the event's cloud verdict (`cloud.boxes`), in the write that already happens.
  - The alert page (on the phone and in the alerts view) draws them over the snapshot.
  - With the toggle off, prompts, calls, events and verdicts are unchanged.
  - Seen on the Pixel 7a. Evidence: `docs/evidence/p74/`.
- **Learned (matters for later items):**
  - `firestore.rules` event writes sit near Firestore's limit of **1000 expressions per request**. One box stored as a map, checked field by field, went over it.
  - So `cloud.boxes` is one encoded string checked by one regex (`web/src/rules/boxCodec.ts`).
  - Labels drop emoji: 8 emoji labels went over the limit too, while 8 labels of 24 CJK characters pass.
  - **Any later item that adds checks to event writes should probe the limit first.** The rules test `accepts the widest boxes, then the snapshot path, a primary ack and a secondary ack` is the canary.
  - The rules suite's 10 s `beforeAll` can time out when the laptop is busy (load ~28 from another project). If it does, run it under `emulators:exec` with `--hookTimeout 60000`.
- **Also fixed:** alert snapshots got `height: auto`. The `height=720` attribute had stretched them on phones.
- **Tests:** unit 1821 passed, plus 1 expected fail. Rules 174 passed. **Cost:** 2 billed confirms.
- **Deferred minors:**
  - a router test for two rules on one cloud-vision frame, and for a dismissed confirm with boxes;
  - the caption and aria-label are said twice to screen readers;
  - the snapshot `<img>` is duplicated in AlertDetail.
- **Blockers:** none.
- **Owner owes:** nothing.
  - Push is still off on the Pixel ("No phone got this alert"). Turn it on before filming (P19).
  - The Pixel is now signed in as iMRUM.

## 2026-11-23: P69 closed without shipping (custom audio rules over-fire)

- **What changed:** no app behaviour. One mislabelled frog positive (`gen-p53-frogs-calling-p3-0`, no frogs) was dropped from the P53 set. The accuracy report now states the custom-audio limit and the two prompts that were tried.
- **Learned:**
  - Custom audio rules on flash-lite fire on similar sounds (chainsaw 60/92, frogs 51/96), and prompt wording does not move flash-lite.
  - Describe-first (v8) on `gemini-3.8-flash` removes the false alarms (94-100% precision), but the model names most real frog calls as birds, ducks or a cat (recall 42%).
  - The quota project's 429s came from App Check token fetches, and describe-first doubles the call rate. Any later sweep needs pacing or a retry.
  - Prompts v7/v8 and the harness `customAudioWith` option stay in the code, unused by the app.
- **Blockers:** none.
- **Next:** none for custom audio before submission. The demo video and judge path (P14, P38) matter more.
- **Owner owes:** nothing.

## 2026-11-23: P75 done (P72/P74 review minors)

- **What changed:**
  - Hub tiles draw boxes only once the video is measured; the alert snapshot keeps percentage placement.
  - The tile's latest boxes no longer vanish when the router's 200-entry log rolls over.
  - The boxes toggle sits in the tile header; on tiles under 360px it drops to its own line.
  - Box coordinates with a leading zero (`0100`) are refused by the codec and `firestore.rules` (**deployed** to `hearthguard-2026`).
  - The boxes-off prompt and schemas are pinned against the pre-P72 text; `/save-p72` returns 400 on a bad path and 413 over 5 MB; the alert image renders once; screen readers hear "Boxes from the cloud check" once.
- **Learned:**
  - The rules were deployed from the branch before merge. Until P75 is on `master`, a rules deploy from `master` would bring back the looser regex (safe, but undoes point 10).
  - A `container-type` on `.tile` would make it the containing block for its positioned media; P75 put the container on `.tile-info` instead.
- **Tests:** web 1852 passed + 1 expected fail; harness 136 passed + 1 skipped; rules 175 passed.
- **Deferred minors** (final review):
  - A cloud call still running when a source detaches re-records its latest boxes (the tile's session check hides them).
  - An unmeasured live video shows "cloud · N s ago" with no boxes, and no tile-level test pins it.
  - Under 360px the source name is hidden on every tile, including audio-only tiles with no toggle.
  - The `firestore.rules` header comment does not say "no leading zero".
  - With the overlay hidden from screen readers, box labels (flame, person) are not read out.
  - The harness `/save` and `/repo` middlewares still decode paths unguarded.
- **Blockers:** none.
- **Next:** merge P75 soon, so `master` carries the deployed rules.
- **Owner owes:** nothing.

## 2026-11-23: P76 done (P75 review minors)

- **What changed:**
  - A cloud call still running when its source detaches (or its boxes toggle goes off) no longer records the tile's latest boxes.
  - Captions name the boxes: hub tile "cloud · flame, person · 12 s ago", alert "Boxes from the cloud check: flame, person". Screen readers now hear the labels.
  - The narrow-tile rule (under 360px) only applies to tiles with the boxes toggle, so audio-only tiles keep their source name.
  - `firestore.rules` header comment says "no leading zero" (comment only, not deployed).
  - Harness `/save` and `/repo` no longer throw on a malformed `%` escape.
- **Tests:** web 1862 passed + 1 expected fail; harness 143 passed + 1 skipped; rules 175 passed.
- **Deferred minors (not queued):** router box check is per source id, not per attachment (a detach and re-attach mid-call records old boxes; the tile hides them); the CSS test pins only the `.tile-name` scope; a label with a comma reads as two labels.
- **Blockers:** none.
- **Next:** nothing queued from this item.
- **Owner owes:** nothing. Worth a glance on the Pixel: the longer hub caption wraps on narrow tiles.

## 2026-11-24: P70 done (live outdoor footage eval)

- **What changed:**
  - The Pi recorded 21 live streams plus Wikimedia Commons videos and 27 public-domain still cams for 10 custom rules; 3,796 clips cut, 3,793 labelled on the quota by gemini-3.1-pro-preview before the Sun 23:58 PT cutoff (quota login revoked on the Pi).
  - Final run (gemini-3.5-flash-lite, prompt v5): 682 rows over 665 clips, 0 errors, $1.48 over three merged runs. `docs/evidence/runs/2026-11-23-p70-final-quota.json`.
  - Owner reviewed all 139 disagreements and 31 sampled clips (181 verdicts, `docs/evidence/runs/2026-11-24-p70-owner-review.json`). `tools/livecap/livecap/score.py` rescores the run offline with them and corrects the liveclips manifests (`--apply`).
  - Per-rule table (P70 item Log): night-scene 100/100, bird-at-feeder 94/100, people-on-beach 92/85, bees-at-hive 88/65, animal-at-waterhole 86/83, bird-on-nest 75/97, snow-or-rain 100/31, bear-in-river 69/86, boat-in-view 66/96, birdsong 73/20 (app) or 73/93 (cloud alone).
  - Only free-license, non-YouTube clips are committed (83, now 82); the rest are scored only.
- **Learned:**
  - The app's audio trigger fired on only 13 of 69 birdsong clips, so the app column's birdsong recall is 20 % while the cloud alone gets 93 %. Custom audio rules for continuous ambient sounds need a trigger path that the loudness/onset gate does not block.
  - Two runs side by side on one App Check debug token hit 429s on 537 calls; run quota harness configs one at a time.
- **Tests:** harness 152 passed + 1 skipped; livecap 71 passed.
- **Blockers:** none. The quota is closed; further cloud runs need Sprint 3 (P44).
- **Next:** new work: let custom audio rules reach the cloud when the trigger does not fire on steady ambient sound (birdsong), then re-run the P70 birdsong clips.
- **Owner owes:** whether to queue the birdsong trigger item; which table goes into the README / Devpost.

## 2026-11-24: P77 done (audio heartbeat for custom audio rules)

- **What changed:** a mic with a custom audio rule sends its loudest 5 s to the cloud every 10 min when no sound event fired (not when silent), asking only its custom audio rules, stopped at half the daily cloud calls. No video clip on a heartbeat; a heartbeat "no" keeps built-in tile warnings. Harness app column and `livecap.score` model it.
- **Result:** P70 birdsong app recall 20 % → 93 % (precision 73 %), equal to the cloud alone, offline from the saved run. P53's custom forest rows: +1 TP, +3 FP.
- **Learned:** loudness cannot separate steady ambient sound (birdsong clips with and without birds both span −5 to −50 dBFS); the adaptive floor climbs to a steady sound in ~30 s. A heartbeat is the plain-signal answer; the harness app column for custom audio rules is exact only for steady sound.
- **Tests:** web 1879 passed + 1 expected fail; harness 153 passed + 1 skipped; livecap 72 OK.
- **Blockers:** none.
- **Next:** with Sprint 3 quota (P44), re-run the P70 birdsong clips on the app path. Optional polish (deferred minors in P77's Log): show heartbeat checks in the hub table.
- **Owner owes:** nothing new. Product call worth a look: a steady sound with a cooldown under 10 min writes an event every 10 min.

## 2026-11-24: P45 closed after the T3 smoke-alarm swap

- **What changed:** six Veo smoke alarms with no usable T3 cadence were replaced by six owner-kept derivations of `smoke-alarm-real-2.mp3` (CC0), so P47's `alarmStress` test passes over the whole manifest. `apply_review.py` has a `RETIRED` set (kept clips taken back out, verdicts untouched) and now carries over the licence rows of clips outside the committed queue.
- **Learned:** the committed `queue.json` is one branch's slice of the Pi's; running `apply_review --write` on it used to drop the other branch's licence rows. Fetch only your own batch's entries from the Pi, not the whole review file.
- **Tests:** web 1967 passed + 1 expected fail; harness 154 passed; clipgen 44 OK.
- **Blockers:** none. **Owner owes:** nothing for P45.
- **Next:** with Sprint 3 quota (P44), re-score smoke-alarm (the logged 60% recall included the retired Veo alarms) and glass-breaking (46%).

## 2026-11-26 — P04 Demo footage and sounds: done (cat clip left out)

- **What changed:** P04 closes with 9 of its 10 files: fall and fire-attended (synthetic, Veo, P33), fire-unattended (NIST, public domain), baby crying, smoke alarm, bark, siren, clap, chime. 3.7 MB in total. The owner chose to leave `cat-counter` out for now. `assets/check.sh` treats it as optional (checked when present) and counts only `demo/` + `sounds/` towards the 50 MB limit.
- **Blockers:** none. P14 is unblocked on P04's side.
- **Next:** P14 (try-the-demo household). It has no cat clip, so its custom-rule demo uses another scene or the live camera.
- **Owner owes:** optional: film `cat-counter` (landscape, static phone, 20–30 s, cat on the kitchen counter, no logos/faces) into `.worktrees/<any>/assets/.cache/owner/cat-counter.*`, then `bash assets/build.sh`, add an `owner` LICENSES row, and run `bash assets/check.sh`.

## 2026-11-27: Sprint 3 quota arrived, Vertex AI only (P44 done)

- **What changed:** project `fb-ailogic26vrt-3323`, free until Sun 2026-11-30 14:00 PT. Lab account signed in on laptop and Pi (gcloud config `hearthguard-quota`; Firebase CLI too). Veo `cat-counter` demo clips generated on the Pi; `assets/demo/cat-counter.mp4` built (check.sh 10/10). clipgen and livecap oracle default to the new project.
- **Learned:** Firebase cannot be added: the lab account is Editor without `resourcemanager.projects.setIamPolicy`; `addFirebase` is 403 in API, CLI and console. Vertex AI works (Veo, gemini-3.1-pro-preview, gemini-3.5-flash-lite). Firebase CLI refuses `login:add` under an AI agent unless `--interactive` is passed (run in a pty).
- **Blockers:** no `--mode quota` harness, hosting copy or AI Logic on Sprint 3; app-path re-scores (P70 birdsong, P45 smoke-alarm and glass-breaking) are billed on `hearthguard-2026` (~$0.50) and wait for the owner's OK.
- **Next:** P14 (now with a cat clip), P38, P18, P19 (Veo/TTS for the video on the quota), P20. After 2026-11-30 14:00 PT revoke the lab account on laptop and Pi.
- **Owner owes:** OK or no for the ~$0.50 billed re-score on hearthguard-2026.

## 2026-11-27: app-path re-score of smoke-alarm, glass-breaking, birdsong (billed, $0.06)

- **What changed:** harness sweep on `hearthguard-2026` (owner approved ~$0.50; spent $0.0605, 100 calls, 0 errors). `docs/evidence/runs/2026-11-27-sprint3-rescore-main.json`.
- **Result:** smoke-alarm P 100 % / R 100 % on the app column (cloud alone 67 % / 100 %; was 60 % recall with the retired Veo alarms); glass-breaking 75 % / 46 % (unchanged, still the weakest audio rule); birdsong (26 committed P70 clips) 89 % / 94 %, confirming P77's offline 93 %.
- **Next:** these rows go into the README (P18) and Devpost (P20) tables. Glass-breaking recall is a known weakness to state plainly or tune.

## 2026-11-28: P78 UX/UI review, screen by screen (done)

- **What changed:** the owner reviewed every screen against mocked alternatives and chose per screen (`docs/design/p78/decisions.md`); all 11 decisions are built (see the item Log). Brief amended (`docs/design/brief.md` §1, 2026-11-28): sign-in, mode picker and join are always dark; the live phone camera is dark and dims to a night light. "Built-in" rules are now the **Rules collection**; the hub has no Sounds panel (sounds live in a rule's actions); the hybrid numbers sit behind ⓘ on the Events card (P19 should open it on camera to tell the hybrid story).
- **Verified:** `cd web && npm test` 2050 passed; build ok; contrast 67 PASS / 0 FAIL. After shots in `docs/design/p78/after/`.
- **Blockers:** none. Not shot: pairing, live camera/night light, signed-in household (need a Google user or paired phone); P38's hosted judge-path check should look at them once.
- **New work (deferred minors from the final review):** a deferred rule removal that fails after the drawer closes shows no error; Escape inside the rules drawer can also close an open ⓘ/menu; hand-written rgb() in the painted gradients; screen-reader gaps (guest hint on "A phone", rule-row summary hidden by its aria-label, ⓘ panel without aria-controls/role). Undecided: should the night light wake when the hub plays a sound or starts a check-in on the phone? Does the hub header wrap past 3.5 rem at 1024–1280 px?
- **Next:** P14 can put "Try the demo" in the mode picker's footer slot; P19 films on this look (now frozen).


## 2026-11-28: P14 Try-the-demo household (done)

- **What changed:** guests now get their own temporary demo household (owner's approach A), not a shared one. "Try the demo" seeds four clip cameras (fire, cat, fall-hold, baby crying), the cat→bark rule, 120 s cooldowns and a 30 s unattended window, then opens the hub. A daily `sweepGuests` function deletes guest households older than 24 h. Clips are served from `assets/demo/` at `/demo/` by a Vite plugin (no copies in `web/public`).
- **Verified:** all suites green (see the item Log). On the emulators without Nano, every rule fired within ~3 min after one consent click.
- **Blockers:** none. The owner approved deploying hosting + functions; the first sweep deletes the old guest households.
- **Later fixes:** rooms match the clips (Living room fire, Kitchen cat). The seed records nobody in the Living room for 10 min, so the first fire is "Unattended fire" (the P05 start floor made it "people present"). A reload no longer counts as "out" in the digest. Alert text names the place once (`inRoom`). The cat clip got a 30 s hold, because the loop-restart motion trigger took every cloud slot with an empty-counter frame.
- **Deployed:** hosting + functions from master `f9750e2`. The first `sweepGuests` run deleted 4 old guest households. On the hosted fresh-profile check, all four rules fired (fall at about 5 min).
- **Owner owes:** nothing. P38 can rerun the hosted judge path.
- **New work:** "Not sent: over the cloud limit" also counts the per-camera 10 s spacing, which reads as if the cap were hit (hub details). A guest hub calls `getIceServers` and gets a 403 in the console. Fall stillness is starved while a fire camera keeps matching (fall took about 5 min on the hosted demo).
- **For P38/P19:** start the demo, click "Check cameras in the cloud…" and wait about 3 min: unattended fire (Living room) comes within seconds, then the cat (~20 s) and the fall (~45 s; the clip holds the person still); baby crying within ~75 s. Restart the demo from the mode picker.
- **New work:** a "demo expired" message when the sweep removes an open guest's household; a test for resuming a half-finished seed; Range support in the dev clip server.

## 2026-11-29: P85 Live example in the rule box (done)

- **What changed:** the new-rule box's example shows what a camera sees now, refreshed every 6 s while the box is open and empty. For example, "A cat sits on a kitchen counter." It shows the scene alone, with no camera name (owner).
  - It comes from on-device Nano through the router's `describeScene()`, on a freshly grabbed frame, rotating through the cameras. Nothing leaves the home, and nothing is recorded.
  - On a busy hub the scene gets a fair turn (owner): after the running check and before queued frames. The demo ran about 20% fewer checks while the box was open (0.33/s down to 0.27/s), and no checks failed.
  - The example falls back to the fixed "Tell me if the dog gets on the sofa…" without Nano, in cloud-vision mode, or when the tab is not the hub.
- **Verified:** `npm test` gives 2136 passed. Checked live on hosted `hearthguard-2026`, in the signed-in lab household and in the guest demo (details in the item Log). Hosting is deployed from the P85 branch, not master. P83's hub redesign is not in that build until it lands; redeploy from master after both merge.
- **Blockers:** none.
- **Owner owes:** sign the lab Chrome profile (Browser 1) back in to Hearthguard; it was signed out to test the guest demo.
- **New work:** none. Seen once and not reproduced: Nano stopped answering tab-wide right after two hub tabs were closed, until a reload. (The demo rules being all off was the owner, by hand.)
- **For P19:** open Rules → + New rule → Custom in the demo, and wait a few seconds; the example follows the clips.

## 2026-11-29: P86 Stream URLs play for every user (done)

- **What changed:** stream cameras now work on the hosted site with nothing to install. Public `rtsp://`/`rtmp://` URLs go through a hosted go2rtc relay VM (`hearthguard-relay`, `https://35-226-141-37.sslip.io`, `tools/stream-relay/`); home-network URLs use a local go2rtc or show "only reachable inside your home network… use a phone". Spec §11 (VM, not Cloud Run).
- **Verified:** live on hosted `hearthguard-2026` as a demo guest (details in the item Log); `npm test` 2170 passed; relay tests 37 OK; selftest PASS.
- **Cost:** the VM bills ~$7/month plus egress (~$0.11/h per stream; 20 streams max). Stop it with the command in `tools/stream-relay/README.md` when no longer needed.
- **Blockers:** none.
- **Owner owes:** nothing. The old rtsplink `live/people` token has expired; `live/traffic` worked on 2026-11-29.
- **New work:** the Add-camera panel's "Relay settings" text still says the relay runs "on this laptop" (`web/src/ui/hub/AddSourcePanel.tsx`, P83's area); deferred minors in P86's Log (hub `::ffff:` IPv6 check, preview-channel origins, egress list tidy).
- **For P19/P38:** a network camera can be shown in the hosted demo by pasting a public RTSP URL.

## 2026-11-29: P88 New-rule flow critique and redesign (done)

- **What changed:** the "+ New rule" flow was critiqued with Impeccable (21/40, `docs/design/p88/critique.md`) and redesigned. It opens on Custom with the box focused; **Generate** is the one primary action before a draft; **Surprise me** shows an unused rules-collection rule as a card to add (never a custom copy, never a rule in use); the form lives under **Advanced** and opens itself with the sentence when Gemini can't be reached. Cards go "Out of date" when the box changes; Cancel asks before discarding; "Added <name>." after adding.
- **Verified:** `npm test` 2201 passed; build ok; checked locally and on hosted `hearthguard-2026` (hosting deployed from the P88 branch at `02ad57f`, so P83's hub redesign is not in that build).
- **Blockers:** none.
- **Owner owes:** redeploy hosting from master after P88 (and P83) merge; `f84cbc8` (Generate clears the Surprise card) is not live yet.
- **Deferred minors (final review):** a failure after a card rewrites the card's "When …" with the new sentence; Add on the Surprise card discards a typed sentence without asking; Generate can lose focus if the box is cleared while drafting; a Surprise card keeps an old Add error when the same single rule is shown again.
- **For P19:** Rules → + New rule: type or press Surprise me, then Generate (Ctrl+Enter works); the draft card shows where it runs and what happens.

## 2026-11-29: P79 Fall is not starved by a busy fire camera (done)

- **What changed:** the router's check queue is fair (a camera whose matches only hit its cooldown gets no priority and its motion ranks as a heartbeat; least recently served first), cloud vision runs in its own lane (one per camera, 4 at once), and an open fall still run gets a forced check when its 30 s are up. Cost unchanged (10 s per camera, daily caps).
- **Verified:** web suite 2284 passed + 1 expected fail; hosted preview channel, fresh profile without Nano: Person fallen 38 s after consent with both fire cameras matching (was about 5 min). `docs/evidence/p79/`.
- **Blockers:** none. P79 is not live until master is redeployed after it merges.
- **For P38/P19:** with the default home cameras, after "Allow cloud checks": fires at ~4 s, cat ~10 s, fall ~40 s; they repeat every ~2 min (120 s cooldowns).
- **Hosting previews:** a preview channel needs its domain on the App Check reCAPTCHA key (`hearthguard`) for anything to work, and Storage CORS blocks P84's manifest from a preview origin.
- **Deferred minors (final review, not queued):** a mode that flips and back within one vision call lets the old answer decide; a check that ends after detach leaves a guarded still timer up to 30 s; a refused forced heartbeat delays the next normal one ~20 s; a timed-out cloud call is not cancelled (briefly more than 4 open); several still rules on one camera use the last one's stillForSec.
- **Owner owes:** redeploy hosting from master after P79 merges.

## 2026-11-29: P87 Demo camera picker (done)

- **What changed:**
  - "Try the demo" and "Restart the demo" open a 13-card picker. Only the picked demo cameras and their rules are seeded (`applyDemoSelection`), and "Change cameras" in the demo hub returns to the picker.
  - Demo clips auto-advance after at least 20 s, and the picker cards play their clips.
  - P84's app code landed on master with this branch.
- **Hosting-wide fix:**
  - Cloud double-checks no longer fail open on a busy hub. AI Logic now uses the standard App Check token (`web/src/firebase/ai.ts`), and AI Logic replay protection is on Monitoring in the console (owner, 2026-11-29). Sending standard tokens while replay is enforced fails with `401 App Check token is invalid`.
  - Cloud failures log `[cloud-confirm] failed <rule> <reason> <message>` in the console. The hub's table still shows only "Cloud couldn't decide".
- **Dropped:** the "Creek, calm day" card. The cloud flood rule confirms calm creek clips inconsistently. The waves pair is the only contrast pair.
- **Blockers:** none.
- **Next recommended:** P84 (more generated clips; Classroom has one published clip and was not seen firing on hosting).
- **Owner owes:** nothing for P87. Keep replay protection on Monitoring unless the app goes back to limited-use tokens.
- **Deferred minors (final review):**
  - A second Shuffle during a running restart is dropped.
  - Apply rewrites a demo rule's sources to demo cameras only, dropping a guest's own camera from it.
  - Concurrent applies with different picks join the first.
  - There is no scroll-padding for the picker's sticky bar.
  - The first apply of all 13 cameras takes about 10 s ("Setting up the cameras…").
- **For P19/P38:** Try the demo → pick cards → Start. The waves pair shows "Dangerous waves" alerting and "Calm waves" staying quiet under one rule.

## 2026-11-29: P80 Details panel does not call spacing a cloud limit (done)

- **What changed:** the hub's details now count frames held back by the 10 s per-camera spacing ("Frames held back: one per camera every 10 s") separately from frames refused by the daily cap or pause ("Frames not sent: daily cloud limit reached or cloud paused"). Decision rows for a held-back frame read "Not sent" / "Held back (one frame per 10 s)". The split uses the router's existing `reason`: `RouterStats` has `cloud.spaced`, and `cloud.capped` is cap or pause only.
- **Blockers:** none.
- **Next:** the "Last 10 decisions" table can fill up with held-back rows (one per incoming frame), which can push real checks out of view. This happened before P80 too; a follow-up could collapse them or leave them out of the table. For P19/P38: the details panel no longer says "cloud limit" unless the cap is really hit.
- **Owner owes:** whether to queue that table follow-up.

## 2026-11-29: P81 Guest hub skips phone-pairing servers (done)

- **What changed:** a guest (demo) hub no longer calls `getIceServers`, so the judge-visible 403 "Guest accounts cannot pair a phone" is gone. `OwnerHub` hands `cloudIceServers` to the phone sources only when `canPairPhone` is true. Hosting was deployed from master `41a43e4`; a fresh guest demo on the hosted site showed no callable request and 0 console errors.
- **Blockers:** none.
- **Next:** new work: on-device LanguageModel requests set no output language, so Chrome warns "No output language was specified in a LanguageModel API request" (supported: en). Setting `en` would clear the last guest-path warning a judge with Nano might see. For P19/P38: the guest hub console is clean apart from Chrome's own Nano warnings.
- **Owner owes:** whether to queue the output-language follow-up.

## 2026-11-29: P94 On-device requests say English (done)

- **What changed:** every on-device `LanguageModel` request now sets English output. The SDK already defaulted to English; the warning came from our direct `availability()`/`create()` calls (`nanoAvailability`, `downloadNano`, the hub's `probeNano`). They and all `onDeviceParams.createOptions` now use `web/src/inference/nanoOptions.ts` (`NANO_VISION_OPTIONS`, `NANO_TEXT_OPTIONS`). The hub probe asks with the vision options, so it agrees with the router.
- **Blockers:** none.
- **Next:** the hosted check (fresh guest demo, a Chrome with Nano, no "No output language was specified") after deploying from master. For P19/P38: the guest console should be clean of that warning.
- **Owner owes:** nothing.

## 2026-11-29: P18 README, licence and architecture (done)

- **What changed:** `LICENSE` (Apache-2.0), root `README.md` and `docs/architecture.md`. The README tells the fire story, then "Try the demo", the hybrid diagram, a table of every Firebase AI Logic use with code pointers, features, accuracy tables (P46/P55, the 2026-11-27 re-score, P53, P69, P48/P49/P56 claims), the smoke-detector note, setup and the disclosure (no pre-existing code; Claude Code used). `tools/check-doc-links.sh` checks that every repo path a doc names exists.
- **Facts the docs now state (keep them true):** cloud caps are per browser, not per household; the rule tester runs on Nano only; a mic with a custom audio rule sends its loudest 5 s every 10 min (P77); escalation clips upload for every confirmed escalate-rule event; glass breaking and call for help ship off; the fall check-in is `generateContent`, not the Live API.
- **Secret scan:** clean of secrets (88 scanner hits, all session ids, public service-account names or fixtures). The owner's email is only in commit authorship.
- **Next:** P20 (go public: author-email rewrite, then make the repo public; check the About section shows Apache-2.0) and P19 (video). The Devpost text can reuse the README's sections.
- **Owner owes:** nothing new for P18. Deferred doc minors are in P18's Log.

## 2026-11-29: P89 Logo goes to this device's home screen (done)

- **What changed:** the header logo goes to the device's home: `/hub`, `/node` or `/alerts` by the current screen, then the saved role, else the picker. A fresh device saves the role of the first role screen it opens. A saved role changes only through the picker (and the camera screen and demo), so following a push on the hub laptop no longer turns it into an alerts device.
  - Impeccable pass on the header: the menu is "Account" plus "This device" (names the role; "Change what this device is", which warns "Stops watching on this laptop" on the hub). "Switch mode" is gone. Groups are announced by screen readers. A tapped menu opens with focus on the list, not on its first item. This applies to every `Menu`.
- **Blockers:** none.
- **Next:** the hosted check of the logo and the new menu after deploying from master.
  - New work: the hub header scrolls sideways on a 390px phone, because the `.status-sound` chip is `nowrap; flex: none` (`web/src/ui/hub/hub.css:37-38`). Found by the P89 critique.

## 2026-11-29 — P95 guest hub spoken alerts fail (TTS 403)

- **Changed:** spoken alerts and the `speak` action use `gemini-3.8-flash-lite-tts`. The old `gemini-3.1-flash-tts-preview` shut down on 2026-11-17 and answers a misleading 403 ("you must enforce Firebase App Check"); App Check settings are fine. 3.8 TTS reads text verbatim (style goes in `speechMetadata.style`) and returns a WAV file on unary calls.
- **Gotcha for later items:** a 403 "must enforce App Check" on one model while others work can mean the model is retired. Check the model's docs page before touching App Check.
- **Next:** `tools/clipgen` (`generate.py`, `apply_review.py`) and `tools/voiceeval` still default to the retired TTS model and would 403 (new work; clipgen waits on P84).
- **Owner owes:** nothing.

## 2026-11-29: P91 Camera card: ready badge and rule chips (done)

- **What changed:** every hub camera card now has a status badge (green Ready, Checking…, the alert's short label in its severity colour, or gray "Not watching · reason") and one chip per rule on that camera, each with a "rule" caption; on a match the matched chip lights and the rest gray. Rules gained an optional stored `label` (≤ 24; `firestore.rules` accepts it; built-ins and demo rules have hand-written labels; the rule writer drafts one). An Impeccable critique (25/40) was recorded in `docs/design/p91-camera-card-critique.md` and all five fixes applied: fixed card anatomy, alarming cards first, info alerts visible, band says what and when, quiet Shuffle.
- **Facts to keep true:** the badge picks the same decision as the verdict line (`verdictDecision` in `verdict.ts`), except that a match stays lit while its rule cools down (unless answered), because the router does not ask about a cooling rule. "Ready" means at least one of the camera's rules can be checked now (Nano for visual rules or cloud vision under its limit; the cloud for audio rules).
- **Blockers:** none. Deploy order: `firestore:rules` before or with hosting (the seed survives old rules by dropping the label, but labels only stick once the rules are deployed).
- **Next / new work:** the verdict line still says "Nothing to report" while a vision rule cools (the badge holds the match; the verdict line does not, a vision analogue of P57). No keyboard path focuses the alarm answers when an alarm arrives (critique persona). At 390 px the hub header crowds and the page scrolls sideways (shell). Deferred minors are in P91's Log. For P19/P38: the cards now read "Ready" with chips, and alarms lead the grid.
- **Owner owes:** whether to queue the three follow-ups above.

## 2026-11-29: P96 README and architecture wording minors (done)

- **What changed:** `README.md` and `docs/architecture.md` now match the code on frames per cloud check (1 for fire and stove, up to 5 for falls and custom rules), `confirmInCloud` (every built-in), boxes (only for tiles with boxes on), per-minute cost ($0.004 vs $0.013), and why P53's and P69's chainsaw/frogs numbers differ (1 vs 2 repeats, one frog clip dropped). "Java 21 or later" is confirmed against firebase-tools.
- **Blockers:** none. Docs only, nothing to deploy.
- **Next:** P20 (submission) can quote the README as it is now. Two optional minors are in P96's Log (the mermaid label and a note on audio built-ins in architecture step 6).

## 2026-11-29: P90 Dark mode and Light mode, app-wide (done)

- **What changed:** each device picks System, Light or Dark from the header menu's Theme group; the choice is saved (`hearthguard.theme`) and applied before the first paint on every route. Until someone picks, every screen follows the system setting, the hub included (owner, 2026-11-29); "the hub is always dark" and the P78 always-dark list are retired. Dark mode is unchanged (pinned by `tokens.test.ts`). Light mode keeps the P40 light tokens, with the painting fades, accent lines and the radio dot fixed through an Impeccable pass. Every dark contrast pair has a light twin (103 pass).
- **Facts to keep true:** System means no `data-theme` on `<html>` (the CSS media query follows the OS); Light and Dark set it. `index.html`'s head script mirrors `theme.ts`'s key. The live camera is dark in every theme and re-applies the saved choice on Stop. Things on footage stay dark (tiles, boxes, labels, demo select circles); QR codes stay white. Anything that fades into the page mixes from `var(--bg)`; lines and rings use `--accent-line`, never `--accent` (1.94:1 on parchment).
- **Blockers:** none. Landed at `27222c9`, hosting deployed, both themes checked on the hosted app.
- **Next / new work:** none required. Deferred minors are in P90's Log. For P19/P38: a judge on a light-OS laptop now sees Light mode first, hub included.
- **Owner owes:** nothing.

## 2026-11-29: P84 Many long demo clips per scenario (done)

- **What changed:** the hosted demo shuffles 24 generated Veo clips from `demo-clips/manifest.json` in the judged bucket: cat 7, fire 4, lab 3, classroom 3, hillside 3, baby 2, creek 1, fall 1. `assets/generated/P84/LICENSES.md` lists each one; all are also in the owner's Drive (`raw/hearthguard-p84/`).
- **Blockers:** the Sprint 3 lab project `fb-ailogic26vrt-3323` went `DELETE_REQUESTED` about 17:28Z on 2026-11-29, about 20 h before its stated end; every Veo call 403s. No more generated clips from it. The Pi runner is disabled, and the lab account's `objectAdmin` on the judged bucket is removed (owner approved).
- **Facts to keep true:** `tools/clipgen/p84_publish.py` now publishes only with the owner's login (`P84_GCLOUD_CONFIG=default`), and refuses after the 2026-11-30 14:00 PT freeze. Realism gate kept about 1 in 10 clips; falls and cat jumps morph most.
- **Next:** P98 (clipgen TTS model) no longer waits on P84. Baby, creek and fall stay under 3 clips unless another Veo quota appears.
- **Owner owes:** nothing.

## 2026-11-29: P38 Judge-path checklist and fresh-profile check (done)

- **What changed:**
  - The demo hub opens with a "What to watch" checklist (left column, guests only, Skip). Row 1 starts the cloud checks without Nano, or says they run on the laptop with Nano.
  - One row per picked camera ticks on its first confirmed alert; clicking a row finds its camera.
  - The last row opens "How it decided". "All rules fired" ends it.
  - Hosted fresh-profile checks pass with and without Nano: every rule fired within about a minute, Calm waves stayed quiet, no console errors, no guest `getIceServers` call.
- **Facts to keep true:**
  - Rows tick only on `status: "confirmed"` events and latch per uid.
  - The checklist opens the details by dispatching `hearthguard:open-hybrid-details` on `window`.
  - The tile carries `data-source-id`.
  - Skip/done are in `localStorage` key `hearthguard.p38.checklist.<uid>`.
- **Blockers:** none. Landed at `8d037f7`; hosting deployed from master.
- **Next / new work:**
  - Without Nano, 7 cameras reach the 300-frame daily cloud limit in about 11 min (owner: leave it).
  - With Nano and 7 cameras, 3 of 18 on-device checks failed ("Check failed"), though every rule fired. Worth a look if it grows.
  - Deferred minors are in P38's Log.
- **For P19/P20:** the judge path is Try the demo → pick cards → Start → follow "What to watch". Without Nano, the one click is "Check cameras in the cloud…" in the card. Testing instructions can say exactly that.
- **Owner owes:** nothing.

## 2026-11-30: P101 On-device check failures with many demo cameras (done)

- **What changed:** Nano's on-device check now must answer every question. Its JSON constraint pins `answers` to the camera's question count (`deviceJsonSchema(n)`, one cached model per count). A reply that repeats a `q` is read by position, only when the labels agree with the positions.
- **Cause:** Nano sometimes ended its `answers` list early (2 of 58 checks locally; 3 of 18 in P38's hosted run), so the router recorded `unanswered: qN` and "Check failed". Not timeouts, load, or image size.
- **Facts to keep true:**
  - Chrome enforces `minItems`/`maxItems` in `responseConstraint` (tested 2026-11-30).
  - `@firebase/ai` 3.1.0 reads `responseConstraint` from the model, not per call. A different constraint needs a different model.
  - `FrameRunner` args carry `questions`. Any new on-device caller should pass it.
  - The SDK opens a new Nano session for each check.
- **Blockers:** none. The hosted 7-camera check waits for the deploy from master.
- **Next / new work:** Nano timeouts under load. On a loaded laptop Nano took 4-26 s per check with 7 cameras, and 1 of 62 checks hit the 30 s `DEVICE_TIMEOUT_MS` ("Check failed"). Options: a longer timeout, fewer cameras checked while slow, or a clearer label for a timeout.
- **Owner owes:** nothing.

## 2026-11-30: P97 Hub header fits a phone (done)

- **What changed:** on phones (≤480px) the hub's status line takes its own row under the logo instead of a 107px sliver. The "Sound is off" chip may wrap, "Turn sound on" is a 44px target, and the compact path of light wraps. The hub at 390px no longer scrolls sideways (541px → 375px). CSS only, in `web/src/ui/hub/hub.css`; desktop unchanged.
- **Blockers:** none. The live check at 390x844 and 1280x800 follows the deploy from master.
- **Facts to keep true:** the phone rules live in one `@media (max-width: 480px)` block in `hub.css`, pinned by `hubPhone.test.ts`.
- **Next / new work:** the `router.test.ts` P79 hallway tests time out at 5 s when the machine is heavily loaded (they pass alone). Worth a longer timeout if they keep failing suites.
- **Owner owes:** nothing.

## 2026-11-30: P92 Classroom demo camera never fires (done)

- **What changed:** the demo Classroom rule now reads "A person has collapsed and is lying on the floor". The old wording, "...on the classroom floor", made Nano answer "not a classroom floor" on clear falls (3/15 frames, against 28-29/30 for the new wording). Households seeded with the old text are rewritten on the next seed. Harness runs and the three classroom clips are committed.
- **Blockers:** none. Hosted check passed after the deploy: a fresh guest with Classroom alone fired in 39 s, on-device.
- **Facts to keep true:** a place name in a demo rule's text can make Nano judge the place rather than the event. Keep demo rule wording to what is visible. Stale seeded texts live in `STALE_DETECT` in `web/src/demo/seed.ts`.
- **Next / new work:** none beyond the deferred minors in P92's Log.
- **Owner owes:** nothing.

## 2026-11-30: P99 Verdict line keeps a match while its rule cools (done)

- **What changed:** the hub card's verdict line and its P91 badge now share one hold (`coolingEvent` in `web/src/ui/hub/verdict.ts`): a matched rule's event leads both until its cooldown ends (120 s for demo rules) or it is answered or dismissed. A later "no" during the cooldown does not clear it.
- **Facts to keep true:** camera frame checks *do* ask Nano about a cooling rule; only the new event is held back (`decisions.ts`). The live "Nothing to report" was a Nano miss. Audio is different: P57 leaves cooling rules out of the cloud call.
- **Blockers:** none. The hosted-demo check (Kitchen cat card holds through its cooldown) waits on the merge and a hosting deploy from master.
- **Next / new work:** an open *warning* alert leads the badge but not the verdict line (the line only leads with open critical ones, P43), so those can still disagree. Deferred minors in P99's Log.
- **Owner owes:** OK to deploy hosting from master after the merge.

## 2026-11-30 — P82 done: demo expired notice, seed resume test, dev Range

- **What changed:** a guest whose household the nightly sweep deletes while the tab is open is signed out and sees "Your demo has ended. Demos are cleared after 24 hours, so choose Try the demo to start a new one." on sign-in, instead of getting a silent empty household. Only a server-confirmed delete counts (`watchHousehold`'s new `gone` flag); permission-denied and cached snapshots still just resolve again. Two tests prove an interrupted demo seed finishes on rerun. The Vite dev clip server answers Range requests (Safari dev).
- **Blockers:** none. No hosted deploy needed (client-only change; the hosted app picks it up with the next hosting deploy from master).
- **Facts to keep true:** `watchHousehold(..., (h, gone) => …)`: `gone` is true only for `!exists && !fromCache`. The expired flag lives in `web/src/demo/useDemo.ts` and is cleared by `startDemo` or any sign-in (SignIn effect).
- **Next / new work:** only the deferred minors in P82's Log (uid check in `expireDemo`, test-store reset in `afterEach`, HEAD/If-Range in the dev clip server).
- **Owner owes:** nothing.

## 2026-11-30 — P100 done: A key answers an alarm

- **What changed:** on the hub, **A** jumps to the newest open alarm's "Seen it" (Enter answers; A again cycles). It never fires while typing, in a dialog or the Rules drawer, or with a modifier. The band says "Press A to answer" (`aria-hidden`; the alert is still announced once). Focus never moves on its own when an alarm arrives (owner's choice).
- **Blockers:** none. The hosted keyboard-only check waits on the merge and a hosting deploy from master.
- **Facts to keep true:** answer buttons are found by `data-alarm-seen` and `data-alarm-at` (`useAlarmShortcut.ts`); any new overlay should be `aria-modal="true"`, or a `.drawer[role=dialog]`, so A stays out of it.
- **Next / new work:** only the deferred minors in P100's Log.
- **Owner owes:** OK to deploy hosting from master after the merge.

## 2026-11-30: P102 P38 review minors (done)

- **What changed:** the demo hub's "What to watch" card fixes five P38 review minors:
  - Row 1 shows a disabled "Getting ready…" until the consent control exists.
  - A repeat row click restarts the camera highlight.
  - The `role="status"` line stays mounted, so "All rules fired" is announced.
  - When done, the card collapses to "All rules fired" with "Show steps" / "Hide steps" (Impeccable's call, delegated by the owner; P38 spec updated). Keyboard focus moves to "Show steps" when the card collapses.
  - "No clip yet" follows the clip-manifest load (`subscribeManifest`/`manifestVersion` in `web/src/demo/clips.ts`).
- **Blockers:** none. Client-only; the hosted app picks it up with the next hosting deploy from master. The card was only checked visually on a static page (no `.env.local` in the worktree): worth a look in the hosted demo after the deploy.
- **Facts to keep true:** `consentReady` is `snap.connected`, true exactly when `HubRouter.Consent` renders its control. The manifest listeners fire in `finally`, so failures notify too.
- **Next / new work:** only the deferred minors in P102's Log. The most visible is that row 1 says "Getting ready…" forever in a second tab (locked hub).
- **Owner owes:** OK to deploy hosting from master after the merge.

## 2026-11-30 — P98 done: clipgen and voiceeval TTS on gemini-3.8-flash-lite-tts

- **What changed:** both offline tools speak with `gemini-3.8-flash-lite-tts`, as the app does. The delivery note goes in `speechMetadata.style` and the text is read verbatim (clipgen splits its prompts at the first `": "`; `prompts.json` is unchanged). WAV replies are no longer wrapped or decoded as raw PCM. voiceeval prices the model at $0.50 in / $6.00 out per 1M.
- **Facts to keep true:** Vertex serves the model only on the `global` endpoint (404 in `us-central1` on `hearthguard-2026`), and clipgen TTS goes there by default. The quota projects are gone, so billed runs need an explicit opt-in: clipgen `--i-know-its-billed` for any project but `fb-ailogic26vrt-3323`, voiceeval `?billed=1` on `voiceeval:main`. Live check 2026-11-30: one phrase through each tool, under a tenth of a cent, audio in `assets/generated/P98/`.
- **Blockers:** none.
- **Next / new work:** `tools/clipgen/test_p53_prompts.py` has 2 failures from before P98 (P92 renamed the classroom rule; p53 counts 0 `classroom-collapsed` prompts). Deferred minors are in P98's Log. `web/src/inference/cost/prices.ts` still keeps the 3.1 TTS row (P95's deferred minor).
- **Owner owes:** nothing (optional: listen to the two files in `assets/generated/P98/`).

## 2026-11-30: P104 P82 review minors (done)

- **What changed:**
  - `expireDemo(sweptUid)` acts only for the swept guest: it never signs out or shows the notice to someone else (e.g. the new guest of "Restart the demo").
  - The P82 SignIn tests reset the demo store in `afterEach`.
  - The dev clip server streams only the requested range, answers HEAD, honours `If-Range` (weak `ETag` + `Last-Modified`), and closes the file when the browser drops a request.
- **Blockers:** none. Points 1 and 2 are client code and tests; point 3 is dev-only. The hosted app picks up point 1 with the next hosting deploy from master.
- **Facts to keep true:** `expireDemo`'s caller must pass the uid of the user whose household vanished. The dev clip middleware must use `stream.pipeline`, not `.pipe`, so aborted video requests don't leak file handles.
- **Next / new work:** only the deferred minors in P104's Log (all dev-only or cosmetic).
- **Owner owes:** OK to deploy hosting from master after the merge.

## 2026-11-30 — P103 done: the card's badge and verdict line share one lead

- **What changed:** `leadEvent()` (`web/src/ui/hub/verdict.ts`) decides what leads a hub camera card for both the verdict line and the P91 badge: newest open critical alarm (same as `alarmFor`, so the card names the alarm "Seen" answers), else newest pending check, open warning/critical alert or cooling match, else the router's decision. Open warnings now lead the line too; any pending event reads "Checking in the cloud…".
- **Blockers:** none. Client-only; the hosted app picks it up with the next hosting deploy from master.
- **Facts to keep true:** add any new "what leads the card" condition to `leadEvent` only, never to `tileVerdict` or `cardBadges` directly.
- **Next / new work:** the hub band and tile colour (`hubStatus`, `tileAlert`, `alarmFor`) treat a pending critical event as an alarm ("Answer it on the Kitchen tile") while the card says "Checking": same kind of disagreement, outside P103's scope. Deferred minors in P103's Log.
- **Owner owes:** a product call: an open warning now stays on the card until answered, but the hub has no answer button for warnings and the tile colour drops them after 10 min. OK to deploy hosting from master after the merge.

## 2026-11-30: P108 Fix stale p53 prompt tests (done)

- **What changed:** the P53 prompt tests check the rules P53 generates (pinned in `P53_RULES`), not every rule in the shared `tools/harness/clips/custom-rules.json`. The clipgen suite is green: 98 tests OK.
- **Blockers:** none. Test-only; no billed calls, no deploy, Pi output unchanged.
- **Facts to keep true:** `custom-rules.json` is shared: adding a rule there (as P92 did with `classroom-collapsed`) no longer touches P53. Changing P53's rule set means updating `P53_RULES` in `tools/clipgen/test_p53_prompts.py`.
- **Next / new work:** none.
- **Owner owes:** nothing.

## 2026-11-30 — P105 done: cooldown chooser in the rule form

- **What changed:** custom rules choose "Default for <alert type>" (Critical 1 min, Warning 5 min, Info 30 min, `DEFAULT_COOLDOWN_SEC`) or a custom duration in seconds/minutes/hours, always shown in words. New rules and writer drafts with no stated cooldown now default to the type's value (Info 30 min instead of 30 s); a stated cooldown lands as Custom (`WriteResult.cooldownStated`). Stored `cooldownSec` is unchanged in shape.
- **Blockers:** none. Client-only; hosting picks it up with the next deploy from master.
- **Facts to keep true:** the writer prompt's 30 means "not stated"; `parseRuleDraft` maps it to the severity default. Built-ins keep their own cooldowns and the old number box.
- **Next / new work:** deferred minors in P105's Log (aria-live on the error, stricter number parsing, "every hour" phrasing, built-ins could get the same chooser).
- **Owner owes:** OK to deploy hosting from master after the merge. Note the behaviour change: a writer-drafted Info rule (e.g. cat → bark) now repeats at most every 30 minutes by default.

## 2026-11-30 — P109 done: P98 review minors

- **What changed:** clipgen/mediagen `--i-know-its-billed` help names non-quota projects; clipgen refuses a TTS prompt with empty spoken text (exit 2); voiceeval reports the phrases it actually ran and drops a trailing ":" from styles; voiceeval README notes that Generate keeps old 3.1 clips. Mediagen tests now strip `CLIPGEN_PROJECT` from the environment and `test_deadline_refuses` uses a post-deadline date (was red).
- **Facts to keep true:** mediagen already refuses billed projects: every request goes through `cg.Vertex.send`, which runs `check_all` (deadline, project, stop time, disk).
- **Next / new work:** none queued. Pre-existing gap: `check_all`'s disk floor checks `tools/clipgen/.out` even for mediagen (`MEDIAGEN_OUT`). Only matters on the Pi with `CLIPGEN_MIN_FREE_GB` set.
- **Owner owes:** nothing.

## 2026-11-30 — P106 done: cooldown countdown on the camera card's rule chips

- **What changed:** after a rule fires, its chip on the hub card reads "can re-alert in 1:40" until the rule's cooldown ends. The value comes from the newest event for that rule and camera (`cooldownLeft`, `web/src/ui/hub/verdict.ts`), including answered and dismissed events, because the router's gate keeps cooling either way. It is rounded up to the 5 s tick and capped at the cooldown. A chip still cooling after an answer is the new `cooling` state (dotted border). A card that is not watching shows no countdown. Screen readers get the same words once, in the label.
- **Blockers:** none. Client-only; hosting picks it up with the next deploy from master.
- **Facts to keep true:**
  - The countdown, the P91 badge and the P99 verdict hold share an end time (`createdAt + cooldownSec`).
  - After an answer, only the countdown keeps going.
  - A hub reload clears the router's in-memory gate, while the countdown still shows (accepted gap).
- **Next / new work:**
  - New item queued from the owner's critique answer: buttons on a rule chip to turn a rule off for a while ("off for X time").
  - Deferred minors in P106's Log.
  - Seen in the critique, predating P106:
    - Warning and info alerts have no answer on the card, so they rarely reach `cooling`.
    - After "Seen it", the where-badge flipped from "Checked in the cloud" to "On this laptop".
- **Owner owes:** OK to deploy hosting from master after the merge, then the Kitchen cat check on the hosted demo.

## 2026-11-30 — P111 done: alerts by email

- **What changed:**
  - Opted-in members get an email next to the phone push: primaries for confirmed push events, backups for escalations.
  - Gmail SMTP from Functions (nodemailer).
  - The address is read from Auth at send time and never stored.
  - Guests get none.
  - The opt-in is `members/{uid}.emailAlerts`, set from a "Your alerts" switch at the top of Household (Impeccable critique and polish).
- **Facts to keep true:**
  - Secrets `SMTP_USER` / `SMTP_APP_PASSWORD` must exist before any functions deploy; both email-sending functions bind them.
  - Email has its own claims (`pushClaims/{id}__email`, `__escalation__email`) and never fails, delays or repeats a push.
  - No email goes out for an acknowledged event or one older than 1 h.
  - Logs carry SMTP codes only, never addresses.
- **Blockers:** none. Functions and rules are live (deployed from the P111 branch, merged with master `38e15d2`); the hosted Household switch waits for a hosting deploy from master.
- **Next / new work:**
  - A "Send a test email" action on the panel (owner's critique answer: queue it).
  - Every app switch's off track is about 1.3:1 against the card (WCAG 1.4.11).
  - Deferred minors are in P111's Log.
- **Owner owes:**
  - OK to deploy hosting from master after the merge.
  - The test event `p111-email-test-1` in household `JfT0…` can be marked False alarm.
  - The owner profile's `emailAlerts` stays on.

## 2026-11-30 — P110 done: hub band, tile, buttons and card agree on a pending alarm

- **What changed:**
  - A critical event still being checked in the cloud (`status: "pending"`) is amber "Checking" everywhere: band "Unattended fire in the Kitchen?" / "Checking in the cloud before alerting your phones.", amber tile, card "Checking in the cloud…", no answer buttons.
  - It turns red and answerable when confirmed, or after 2 min if the check was orphaned (`CHECK_STALE_MS`, fail-open).
  - An open warning now leaves the card after 10 min, the same as the tile (owner's answer to P103's question).
  - Shared predicates live in `web/src/ui/hub/verdict.ts` (`isAlarm`, `isCheckingAlarm`).
- **Blockers:** none. Client-only; hosting picks it up with the next deploy from master.
- **Facts to keep true:**
  - A pending event has alerted nobody: `functions/src/notify.ts` pushes and `escalate.ts` escalates only confirmed events.
  - The answer buttons (`alarmFor`), the band, the tile colour and the card lead (`leadEvent`) must use the same `isAlarm`/`isCheckingAlarm` with the same `now`.
- **Next / new work:** deferred minors in P110's Log (disconnected-hub line vs badge for an old warning; "and N more" for several pending checks).
- **Owner owes:**
  - OK to deploy hosting from master after the merge.
  - A look at the band wording "Unattended fire in the Kitchen?" (changed from the spec draft by Impeccable clarify).

## 2026-11-30 — P114 done: reposition for any place you care about

- **What changed:** visible copy and docs reworded from "home monitor for a household caregiver" to "a private AI camera for any place you care about", custom rules first. Vocabulary: privacy says "your devices" (always with "unless something is probably wrong"), the Household screen and menu item are "People", "All quiet.". Copy table: `docs/design/p114-copy.md`. PRODUCT.md is now tracked; brief §1 amended; README leads with custom rules.
- **Facts to keep true:** code identifiers, the `/household` route and AI prompts still say household/home on purpose. `web/src/ui/copy.test.ts` guards the loading and privacy strings; `household/members.test.ts` fails if a member error says "household".
- **Blockers:** none.
- **Next / new work:** (1) `rulePrompt.ts` accepts only sentences sensed "in a home", so a beach or field rule typed into the plain-English writer may be rejected; worth a prompt change with a quick eval before the P115-P117 captures if any showcase types such a rule. (2) Six deferred copy minors in P114's Log ("Home status" aria-label, "Room" label, "more rooms", "facing the room", guest "Add one" link, "24 h" wording).
- **Owner owes:** OK to deploy hosting and functions (the owner-name and email-footer strings) from master after the merge.

## 2026-11-30 — P107 done: P100 review minors (A-key alarm shortcut)

- **What changed:**
  - A works from checkboxes, radios, switches and ranges; only text-like inputs (and textarea, select, contenteditable, dialogs) block it.
  - "Press A to answer" hides while an answer is saving.
  - After answering from the keyboard, focus stays on the answered camera card (`<article tabIndex=-1>`), never on another alarm's button.
- **Blockers:** none. Client-only; hosting picks it up with the next deploy from master.
- **Facts to keep true:**
  - React 19 re-focuses the previously focused element after each commit, so a re-sort of tiles (alarming first) does not lose the card's focus; `HubScreen.test.tsx` "P107 review" guards it.
- **Next / new work:** deferred minors in P107's Log.
- **Owner owes:** OK to deploy hosting from master after the merge.

## 2026-11-30 — P119 done: switch off state meets 3:1

- **What changed:** every `input.switch` shows off as an outlined track (2px inset `--muted` ring, `--muted` knob); on stays filled `--accent-line` with a white knob. Off went from 1.47:1 (light) / 1.27:1 (dark) to 6.50 / 7.11. Forced colours now draw the switch in system colours. Pairs in `docs/design/contrast-pairs.json`, pin test `web/src/ui/shell/switch.test.ts`.
- **Blockers:** none. CSS only; hosting picks it up with the next deploy from master.
- **Facts to keep true:** transitions stay opacity/transform only (`tokens.test.ts`), so the knob colour snaps; `input.switch` must keep `box-shadow: none` when checked.
- **Next / new work:** deferred minors in P119's Log (faded off rule row pair, forced-colors focus outline colour, disabled in forced colours).
- **Owner owes:** OK to deploy hosting from master after the merge.

## 2026-11-30 — P121 done: rule writer understands places beyond home

- **What changed:** the plain-English rule writer prompt (`web/src/inference/text/rulePrompt.ts`) speaks of any watched place ("Places watched here (rooms or areas)", "a private AI camera"); `understood` no longer depends on the place list; "the weather somewhere else" joins the reject list. texteval gained `outdoor` and `empty` households and r49-r55.
- **Learned:** Nano is sensitive to "indoors or outdoors": it then accepted "tell me if it rains in Paris". Both models already accepted outdoor rules with the old prompt. The texteval dev server's watcher can miss a quick rewrite of a file: restart it (`--force`) and check the module the page loaded before trusting a before/after run. Cloud calls from the owner's Chrome (Browser 1) failed with `auth/network-request-failed`; Playwright's browser worked.
- **Blockers:** none.
- **Next:** deploy Hosting from master (done in the P121 session if the owner approves) before the P115-P117 captures.
- **Owner owes:** OK to deploy Hosting from master.

## 2026-11-30: P93 P87 review minors (done)

- **What changed:** a Shuffle or auto-advance during a camera restart now restarts it once more (no more saved-vs-playing clip mismatch). Demo rules keep the guest's own cameras (and `"all"`) and are deleted only when none is left. A later picker apply with a different pick runs after the current one, latest wins. The picker's sticky bar no longer covers a focused card (`scroll-padding-bottom`). The demo seed's writes go out in parallel phases (rules still before cameras, the first-run marker still last).
- **Blockers:** none.
- **Hosted (deployed from master `6408685`):** a fresh guest's select-all apply takes about 4.1 s (was 11.6 s), over the 3 s target. The owner accepted it on deadline day; the Start button's "Setting up the cameras…" covers the wait.
- **Next:** if it matters after the deadline, a camera-count label on Start or fewer round trips (`saveSource` reads before every write). Deferred minors in P93's Log.
- **Owner owes:** nothing.

## 2026-11-30 — P118 done: send a test email

- **What changed:** People → "Your alerts" has "Send a test email". The callable `sendTestEmail` emails the signed-in member at their own verified address, whether email alerts are on or off. Limit: 1 per minute and 5 per 24 h per member (`households/{hid}/emailTests/{uid}`, Admin-only). Live on hosted. The owner received the test email (log 17:34:53Z `email-test sent`, no address logged).
- **Learned:** the Firebase JS SDK appends " [status]" to HttpsError messages ("email-off [503]"), so a client that maps the server's reason must read the first word, or the reason should travel in `details`.
- **Hazard:** the local functions emulator reads the real SMTP secrets from Secret Manager when `functions/.secret.local` has no non-empty value for them. Any emulator run of `sendTestEmail`, `onEventWritten` or `escalateSweep` on this laptop sends real Gmail (two P118 test emails went to a made-up example.com address). Before using the functions emulator, write an untracked `functions/.secret.local` with `SMTP_USER=emulator-off` and `SMTP_APP_PASSWORD="   "`.
- **Blockers:** none.
- **Next / new work:** deferred minors in P118's Log (client timeout under the SMTP timeouts, countdown after a failed send, removed-member message, reason in `details`).
- **Owner owes:** nothing. Expect up to two bounce notices in the alerts Gmail.

## 2026-11-30 — P125 done: the demo offers this device's camera

- **What changed:** the demo picker opens with "Start here": this device's camera (only when one exists; ticking it is the only thing that asks for camera permission), dangerous and calm waves, and cat on the counter, the last three ticked by default (replaces P87's four home cameras). Picked, the camera becomes a live `local` source `demo-own-camera` in the demo hub, watched by the built-in fire and fall rules. A guest's cloud vision is capped at 10 frames a day for the clips and 10 for their camera, per browser, apart from the signed-in 300 (Remote Config `cloud_guest_clip_frames`, `cloud_guest_own_frames`, defaults 10; not in the live template until set in the console). Hosting deployed from master `c23b36f`; the live bundle holds P118 too.
- **Blockers:** none.
- **Next / new work:** six deferred minors in P125's Log (no-device-id seed, picker limits from Remote Config, first-render guest flag, own camera kept on edited demo rules, cancel preview on Start, consent wording). The waves clip's burned-in "CAM 01 · SHORELINE" text now sits in the first row. The P87 "Clips still generating" text is 2.4:1 on its poster.
- **Owner owes:** a quick real-camera run on the hosted app (laptop with Nano, and the Pixel); optionally set the two guest limits in the Remote Config console; decide whether the own camera should stay on demo rules a guest adds it to.

## 2026-11-30 — P112 P105 review minors (done)

- **Changed:** cooldown error is a polite live region; cooldown amounts accept plain decimals only (`PLAIN_DECIMAL`); the rule writer reads "every hour" / "every half hour", and a "once …" cooldown wins over an earlier bare "every day"; the chooser remembers the last custom in the Default handler, not during render. Item 5 kept (owner).
- **Learned:** `String.match` takes the leftmost match across alternatives, so a broad alternative can steal from a precise one later in the sentence; try precise patterns first.
- **Blockers:** none.
- **Next / new work:** deferred minors in P112's Log (hyphenated "half-hour", global `.field-error:empty`, hint link on the amount box, comma decimals).
- **Owner owes:** nothing.

## 2026-11-30 — P128 New app icon from appIcon.png (done)

- **Changed:** the app, maskable, apple-touch and push icons come from the owner's Codex-generated `appIcon.png` (phone camera under signal arcs) via `tools/icons/make_icons.py`; the tab favicon is a hand-drawn simplified phone-and-arcs SVG. The header lantern mark stays.
- **Learned:** the source tile's shaded rim is as dark as the artwork; detect artwork as dark *and* saturated (red minus blue > 110). Headless Chrome (`--screenshot --default-background-color=00000000`) renders an SVG favicon to PNG when no SVG rasteriser is installed.
- **Blockers:** none.
- **Next / new work:** four deferred minors in P128's Log.
- **Owner owes:** delete the root `appIcon.png`; the image prompt, if kept, for `assets/generated/P128/LICENSES.md`.

## 2026-11-30 — P129 In-app mark becomes the new app icon (done)

- **Changed:** the lantern mark is gone from the app. The header, sign-in, join, camera night light and the camera's empty state show the app icon's phone camera under signal arcs (phone `--accent-line`, arcs `--flame`). The favicon's lens is centred to match. Design docs and PRODUCT.md updated; Settled "mark stays" amended by the owner.
- **Learned:** P128 changed only the files the browser and OS use as icons. "Icon everywhere" for this owner includes the in-app brand mark.
- **Blockers:** none.
- **Next / new work:** none.
- **Owner owes:** nothing.

## 2026-11-30: P115 duck showcase take (done)

- **What changed:** the owner's `rubber_duck_demo.mp4` is proven to fire a rubber-duck rule (harness 4/4, 0 false; and live in the app). One take of "use your spare phone" is recorded on the submission code (`video/takes/P115/`, shot list `video/transcripts/P115.md`).
- **Learned:** the Android emulator's webcam path (v4l2loopback) is unreliable: only `/dev/video0-9` are listed, the format locks while the emulator holds the device, colours come out R/B-swapped and the frame is cropped. Desktop Chrome with `--use-file-for-fake-video-capture=<y4m>` plus a CDP mobile viewport is a dependable phone stand-in. Chrome 158 on this laptop has no Gemini Nano: `unavailable` in existing profiles, `downloadable`/`downloading` with nothing written in a fresh one; enabling the on-device flags in P19's hub profile deleted its old model. P85's live suggestion needs Nano.
- **Blockers:** none for P115. Nano is unavailable on the hub laptop, so takes show cloud checks.
- **Next / new work:** P131 decides whether to reuse this take (local build) or re-record on hosted. Possible app nit: the rule draft card says "On this laptop" when cameras are checked in the cloud.
- **Owner owes:** a Sunday 21:52 "Person fallen" alarm is still open in the real household (could not be acknowledged from P19's hub profile).

## 2026-11-30: P131 demo takes on the submission build (done)

- **What changed:** all showcase takes are recorded on the submission code (`video/takes/P131/`, shot list `video/transcripts/P131.md`): duck in hybrid mode (Nano matches on the laptop, the cloud confirms 2.5 s later) to sit beside P115's cloud-only take, plus cat-with-bark and dangerous-vs-calm waves on the hosted Try the demo.
- **Learned:** this laptop's default audio output is HDMI (`alsa_output.pci-0000_01_00.1.hdmi-stereo-extra1`); record its `.monitor`, not the analog one (the duck and first demo takes are silent for that reason; only the bark needed sound). A second `--profile-directory` inside P19's hub user-data-dir shares the Nano model (stored at the user-data-dir level) with clean storage, so the hosted demo runs on-device without loading the owner's household. The window manager reports doubled coordinates, so `wmctrl` placement of a scaled Chrome window is unreliable; the phone stand-in was filmed as a 411x731 CDP viewport at the top-left of DP-4 (618x1098 px at +0+514). The live suggestion offers "Yellow rubber duck on a tiled floor" when Nano is ready; the rules drawer stays open after Save and hides the Events column.
- **Blockers:** none.
- **Next / new work:** P132 edits from these takes. No new items.
- **Owner owes:** nothing new (the Sunday "Person fallen" alarm from P115 is still open in the real household).

## 2026-11-30 — P130 Devpost last check
- Checklist: `docs/evidence/devpost-last-check.md`. Blocker was the private repo; owner OK'd making it public as-is. README licence now GPL-3.0 to match LICENSE.
- Owner still owes: Devpost form fields, public YouTube link (≤3 min, English), Submit before 14:00 PT.

## 2026-11-30 — P132 demo video edit (done)

- **What changed:** final 2:19 demo cut rendered with Remotion from the P115/P131 takes, Gemini TTS narration, deglitched recordings; `video/youtube.md` holds the YouTube text. Owner approved it for upload.
- **Pitfalls:** a style instruction in front of the TTS text is read aloud (send plain text only); `@remotion/media` `<Video>` jitters in renders, use `OffthreadVideo`; screen recordings carry one/two-frame glitches: clean with `video/p132/deglitch.py`, check with `video/p132/scan.py`.
- **Blockers:** none.
- **Next / new work:** P20 (submission) uses the YouTube link. No new items.
- **Owner owes:** upload the video as Public and put the link on Devpost.
