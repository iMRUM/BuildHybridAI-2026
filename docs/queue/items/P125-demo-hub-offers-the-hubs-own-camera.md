# P125 — Demo hub offers the hub's own camera (Impeccable)

Status lives in the index (`../README.md`), not here.

## Why

"Try the demo" seeds only bundled clip cameras. When the judge's machine has a camera, the demo hub should offer to add it as a real live camera, so the judge sees their own room checked on-device alongside the clips.

## Sources

- `web/src/demo/DemoCameraPicker.tsx` (P87 picker), `docs/design/p87-camera-picker.md`
- `web/src/demo/seed.ts` (`applyDemoSelection`, `currentDemoSelection`), `web/src/demo/catalog.ts`
- `web/src/sources/local.ts` (`scanDevices`, `createLocalSource`)
- `web/src/ui/hub/HubScreen.tsx` (demo hub bar, "Change cameras")

## Decided

- The hub's camera is offered only when one exists: no option, and no empty or disabled row, when there is none.
- Camera permission is asked only when the guest picks it.
- The option and its states go through Impeccable.

## Open question

Where does the option live (the demo camera picker, the demo hub bar, or both), is it selected by default, and which rules watch it?

## Done when

- A demo guest on a machine with a camera can add it from the demo flow, and it runs as a live tile in the demo hub.
- On a machine without a camera, nothing about it shows.
- Unit tests cover both cases.
- It has had an Impeccable critique and polish pass.
- `cd web && npm test` passes.
- Verified on the hosted app.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-30: added via /add (owner approved), placed first among todo rows so the P115-P117 captures can show it.
