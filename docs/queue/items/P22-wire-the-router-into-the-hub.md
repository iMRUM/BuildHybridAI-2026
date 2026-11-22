# P22 — Wire the router into the hub

Status lives in the index (`../README.md`), not here.

## Why

P09 shipped `/hub` against a typed `HubRouter` interface with a disconnected router. The counter therefore reads "Router not connected yet", and no camera on the hub is actually checked. P08's router must be mapped onto that interface so the hybrid counter, decision log, Nano status and pause/consent banner show real data on the screen judges look at most.

## Sources

- `docs/superpowers/specs/2026-11-18-p09-hub-dashboard-design.md`: "The `HubRouter` interface (`ui/hub/routerPort.ts`)" and "Merge order with P08"
- `docs/superpowers/specs/2026-11-18-p08-on-device-router-and-hybrid-loop-design.md`: "Attribution and counters" and "Nano unavailable: pause and cloud vision mode"
- `docs/queue/knowledge-log.md`: the 2026-11-18 P09 entry
- `web/src/ui/hub/routerPort.ts`, `web/src/ui/hub/useHubRouter.ts` (`pickRouter`), `web/src/inference/router/README.md`

## Decided

- Add `web/src/ui/hub/routerAdapter.ts`, mapping P08's router and its `StatsSnapshot` onto `HubRouter`:
  - `recent` comes from `log`;
  - `audioClipsUploaded` comes from `cloud.audio`;
  - `state` is passed through unchanged;
  - `model` comes from P08's device-model availability;
  - `Banner` is `NanoPauseBanner` + `CloudVisionConsent`.
- The hub owns the pipelines and calls `attach`/`detach`. The adapter must tolerate attach/detach for sources that have ended.
- `pickRouter` returns the adapter in production; `?fakeRouter=1` stays dev-only.
- Ask P08's owner to add `sourceId` to `Decision`. Until then, tiles match decisions by name + room.

## Open question

Does P08's `createRouter` accept pipelines from outside, or does it start its own? If it starts its own, how does the adapter share one set of pipelines with the hub's previews?

## Done when

- `/hub` shows real on-device and cloud counts and latencies while `fire-unattended.mp4` plays, verified in Chrome against the emulators.
- The Nano status on `/hub` matches `/debug/router`.
- With Nano disabled, the hub shows P08's pause banner and consent flow.
- `npm --prefix web test` and `npm --prefix web run build` pass.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-18: added by the P09 session (new work from P09). Written in P09's branch because that session could not commit in the root checkout; it reaches master when P09 merges.
- 2026-11-18: **done.** Session `013837e5-72e1-4258-8c30-70eb3bca522f`.
  - **Spec:** `docs/superpowers/specs/2026-11-18-p22-wire-router-into-hub-design.md`. **Plan:** `docs/superpowers/plans/2026-11-18-p22-wire-router-into-hub.md`.
  - **Changed:**
    - `web/src/ui/hub/routerAdapter.tsx` (new) maps P08's router onto `HubRouter`. It starts in the background (hub lock → `createFirebaseRouter` → `watchRules` → settings → `start`), queues attaches until ready, and reports `starting`, `locked` or `off` + `error`. `stop()` mid-init releases everything. `Banner` is P08's `NanoPauseBanner`, which includes the consent flow.
    - `HubRouter` gained `setSettings?`, and its snapshot gained `error?`.
    - `pickRouter(search, hid)` returns the adapter; `?fakeRouter` stays dev-only.
    - `HubScreen` passes the household settings and shows "Couldn't start the hub: …".
    - `HybridStrip` reads "Checking on-device AI…" while starting, "Running in another tab" when locked, and "Hub didn't start — reload to retry" when the router fails to start.
    - P08's `Decision` gained `sourceId`; the open question is answered: P08's `attach` takes outside pipelines.
  - **Tests:** `npm --prefix web test`: 52 files, 426 tests pass. `npm --prefix web run build`: OK.
  - **Live check** (Claude drove the owner's Chrome, Firestore/Auth emulators, Nano available, a newly registered App Check debug token in the git-ignored `web/.env.local`, `fire-unattended.mp4` as a URL source in Kitchen):
    - **DW1:** `/hub` strip reads "8 on-device checks · 1 cloud confirmation · 4 frames left the home, all with a reason". On-device median 3.7 s, p95 7.3 s; cloud 3.9 s. The decision log fills, and the event is `Unattended fire` · on-device → cloud confirmed, with the cloud's alert text. An earlier run with the revoked `p08-dev` token got a 403 from App Check; the hub failed open ("cloud didn't answer, alert sent anyway").
    - **DW2:** `/hub` shows "Gemini Nano ready", matching `/debug/router` "Nano available".
    - **DW3:** `/hub?nano=off` shows the red "cameras paused" pill and P08's pause banner. "Use cloud vision…" opens the consent dialog; Allow switches to "Cloud vision mode" (tile badge: cloud vision); Turn off works.
    - **DW4:** tests and build pass (above).
  - **Final review** (fresh reviewer, opus): no Critical or Important findings. One minor was regraded and fixed: the false "cameras paused" pill when locked or failed (test RED→GREEN). Deferred minors are in the knowledge log.
