# P22 — Wire the router into the hub (short design)

Queue item: `docs/queue/items/P22-wire-the-router-into-the-hub.md`. Approved by the owner 2026-11-18.

## Intent

`/hub` (P09) runs against `HubRouter` with a disconnected router, so the hybrid strip says "Router not connected yet" and no camera is checked. Map P08's real router onto `HubRouter` so the counter, latencies, decision log, Nano status and pause/consent banner show real data on the screen judges look at most.

## Goals / non-goals

- Goal: production `/hub` drives P08's router with the hub's own pipelines; counts, latencies, Nano status and the pause banner are real.
- Non-goal: changing router behaviour, the hub layout, or the debug page.
- Anti-goal: a second router or a second set of pipelines per source (duplicate events, double camera use).

## Approaches

1. **Adapter over an async-started router (picked).** `HubRouter` stays synchronous; the adapter starts the real router in the background (lock → create → rules → start), queues `attach` calls until ready, and reports `starting`/`locked` meanwhile. Keeps P09's screen and tests untouched.
2. Make `HubRouter` async / have the hub await the router before rendering. Rejected: rewrites P09's hook and screen and its tests for no user-visible gain.
3. Let the router own pipelines. Rejected: the hub already owns them (previews, retry, file pick), and P08's `attach` accepts outside pipelines — the item's open question is answered "yes, it accepts them".

## Design

- `web/src/ui/hub/routerAdapter.ts`: `createRouterAdapter({ hid, deps? })` returns `HubRouter`. Injectable deps (for tests): `acquireLock`, `createRouter`, `watchRules`.
  - Init: acquire hub lock → `null` ⇒ state `locked`, `connected: false`. Else create the Firebase router, `watchRules → setRules`, apply latest settings, `await start()`, then flush queued attaches. `stop()` before init finishes cancels it and releases everything it got.
  - Snapshot mapping from `StatsSnapshot`: `recent` = `log` (with `sourceId`), `audioClipsUploaded` = `cloud.audio`, `audioChecks` = `cloud.audio`, `visionChecks` = `cloud.vision`, `state` as is, `connected: true` once ready. `model` from `router.availability()` / `onAvailability` (`downloading` → progress `null`), so it matches `/debug/router`. Snapshots are cached until stats/availability/state change (useSyncExternalStore).
  - `attach(sourceId, pipeline, source)` → `router.attach({source, pipeline})`, keeps the detacher; re-attach replaces it. `detach` of an unknown/ended source is a no-op. `stop` detaches all, stops the router, unsubscribes rules, releases the lock.
  - `setSettings(s)` (new optional `HubRouter` member): stored and forwarded; the hub calls it when household settings change.
  - `Banner`: a component that subscribes to the adapter and renders P08's `NanoPauseBanner` (which includes `CloudVisionConsent`) once the router exists, nothing before.
- `pickRouter(search, hid)`: adapter in production and dev; `?fakeRouter` stays dev-only.
- P08 `Decision` gains optional `sourceId`, set wherever the router records a decision for a source (owner approved touching `web/src/inference/router` for this). Tiles then match by id; name + room stays as fallback.

## Left to the builder

Exact test layout; how `HubScreen` passes `hid` and settings to the router (via `WithHousehold`).

## Verification

- Unit tests for the adapter with a fake router; existing hub tests still pass. `npm --prefix web test`, `npm --prefix web run build`.
- Live (Claude drives the owner's Chrome, emulators, Nano available): `/hub` shows real on-device and cloud counts and latencies while `fire-unattended.mp4` plays; Nano status matches `/debug/router`; with `?nano=off` the pause banner and consent flow appear.

## Chain instructions

- When reaching `superpowers:finishing-a-development-branch`, run `/pick done P22` first, which closes the item and then finishes the branch.
- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute <spec path>` in place of `superpowers:writing-plans`.
