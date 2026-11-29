# P87 — Demo camera picker (3×3 scenario grid) and autoplaying shuffle cards

Status lives in the index (`../README.md`), not here.

## Why

"Try the demo" now drops a judge into one fixed household. A grid of nine scenario cameras, each a use case with its rules already loaded, lets the judge choose what to see and puts every alert type (on-device, cloud-confirmed, audio, custom rule, escalation) one click away. Cards that autoplay, with a shuffle button, keep the hub alive without any setup.

## Sources

- `web/src/demo/` (catalog, seed, useDemo; on P84's branch also `clips.ts` and `DemoShuffle.tsx`)
- `web/src/ui/shell/ModePicker.tsx` and `web/src/demo/DemoModePicker.tsx` (where "Try the demo" starts)
- `web/src/ui/hub/SourceTile.tsx`, `web/src/ui/hub/HubScreen.tsx` (stream cards)
- `docs/superpowers/specs/2026-11-29-p84-many-long-demo-clips-design.md` (scenarios, manifest, shuffle)
- `docs/superpowers/specs/2026-11-28-p14-try-the-demo-household-design.md`
- The Impeccable skill (`impeccable:impeccable`) and `docs/design/`

## Decided

- Owner request, 2026-11-29: after pressing "Try the demo" the user sees a 3×3 grid of "cameras" and can select several.
- Each camera showcases one use case of the app, with pre-loaded rule(s) covering different alert types, and plays a generated clip that fits the showcased rule.
- In the demo hub, every stream card autoplays generated clips that fit its scenario, and each card has a shuffle button that changes the playing clip.
- Designed with the Impeccable skill.
- Builds on P84's clip manifest, extra cameras, seeded rules and shuffle button.

## Open question

Which nine scenarios (P84 has 8 cameras)? What happens with zero or all nine selected? Can the judge return to the grid from the hub? Does autoplay play sound?

## Done when

- On the hosted app, "Try the demo" shows the 3×3 grid; the judge can select several cameras, and only those appear in the hub, with their rules seeded.
- Every selected card autoplays a scenario clip, and shuffle switches to a different clip for that scenario.
- Each of the nine cameras' rules fires from its clips.
- An Impeccable critique pass is recorded.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-29: added via /add, owner approved. Depends on P84 (clip manifest, cameras, seeded rules, shuffle).
