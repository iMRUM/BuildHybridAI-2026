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
- 2026-11-30: done (session 97486c01-933e-4dca-b462-96fa3059fa0d, not dispatched). Spec `docs/superpowers/specs/2026-11-30-p125-demo-own-camera-design.md`, plan `docs/superpowers/plans/2026-11-30-p125-demo-own-camera.md`. Owner decisions in the brainstorm: a "Start here" section leads the picker (this device's camera when one exists, dangerous and calm waves, cat on the counter); the three clips are the new default selection; the own camera is never ticked by default and stays first even without Nano; a guest gets 10 cloud frames a day for the clips and 10 for their own camera (Remote Config `cloud_guest_clip_frames`, `cloud_guest_own_frames`, defaults 10). What changed: `demo-own-camera` (a `local`, video-only source) rides in the demo selection and is added and removed by `applyDemoSelection`, its device id saved on this browser before the seed; `CloudCaps` counts a guest's frames in two daily buckets apart from the signed-in 300, and each hub tile reads its own bucket's stop; `CloudStopBanner` names which budget ran out; the Nano banner no longer tells guests the cameras are "not your camera". Impeccable critique 26/40 (dual-agent) and a polish pass on all five issues plus the banner copy (`docs/design/p87-camera-picker.md`, P125 section). Final whole-branch review (fresh reviewer): 0 critical, 1 important (emulator seed tests still expected the old default; fixed, plus a real-rules own-camera case), 6 minor deferred: a camera with no device id is seeded without a binding; the picker shows code-default limits, not Remote Config's; a guest hub's first render can briefly read the signed-in cap; Change cameras strips the own camera from a demo rule the guest added it to (follows the spec); `finish()` does not cancel an in-flight preview open; the no-Nano line says "are checked in the cloud" before consent. Tests after merging master (P118): `cd web && npm test` 190 files, 2837 passed, 1 expected fail; `npm run test:rules` 189/189; `npx tsc --noEmit` clean; `npm run build` built. Evidence: `docs/evidence/p125/local.md`, `docs/evidence/p125/hosted.md` (hosting deployed from master `c23b36f`; live flow passed with a fake camera; real camera, phone and Nano Chrome not covered by the run).
