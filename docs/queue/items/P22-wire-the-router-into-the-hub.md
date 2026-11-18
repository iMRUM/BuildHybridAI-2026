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
