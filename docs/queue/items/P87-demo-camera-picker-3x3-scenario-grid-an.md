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
- 2026-11-29: **Done.** Session `62d31866-7333-456b-97db-1d77875971dd`. Spec `docs/superpowers/specs/2026-11-29-p87-demo-camera-picker-design.md`, plan `docs/superpowers/plans/2026-11-29-p87-demo-camera-picker.md`. Landed on master (with P84's committed app code) and deployed to hosting (`index-Bf-f0g89.js`).
  - **Built:**
    - "Try the demo" and "Restart the demo" open a 13-card camera picker (`/demo/cameras`, Impeccable picture tiles; the cards play their clips, still under reduced motion).
    - Only the picked cameras and their rules are seeded; the waves pair shares one rule.
    - "Change cameras" in the demo hub, with "Back to the hub".
    - Demo clips auto-advance after at least 20 s (a looping element, so Chrome's captured track never ends).
    - Curated P53 clips are bundled at `/demo/p53/`.
  - **Changes from the spec:**
    - Clips swap by restarting the camera: an in-place `src` swap freezes the captured track.
    - Picker cards play their clips (owner).
    - The "Creek, calm day" card is dropped. The cloud flood check confirmed calm creek clips on and off, and households that have it lose it on their next apply.
  - **Found and fixed (affected every hub, not only the demo):** hosted cloud double-checks failed open in 0 ms. Limited-use App Check tokens meant one reCAPTCHA exchange per AI call; a burst got a 403, and App Check then blocked the page for 24 h (`appCheck/throttled`). The fix uses the standard token (`web/src/firebase/ai.ts`). Owner set AI Logic replay protection to Monitoring (Basic stays enforced). Cloud failures are now logged with their reason (`[cloud-confirm]`).
  - **Tests:** `npm test` 2269 passed (1 expected fail); `npm run test:rules` 181 passed; `python3 -m pytest tools/demo` 6 passed.
  - **Hosted check** (`docs/evidence/p87/hosted.md`, 14 then 13 cameras, owner's Chrome with Nano):
    - The picker, Select all, Start, auto-advance, Change cameras, Restart the demo and retiring the calm creek all work.
    - Rules seen firing: unattended fire, den (people present), person fallen, cat on the counter, baby crying, smoke alarm, chainsaw, lab bench, hillside smoke, creek flooding, dangerous waves.
    - Calm waves stayed quiet (cloud said no).
    - **Not seen firing on hosting: Classroom.** Its only clips are P84's generated ones in Storage (one published so far).
  - **Evidence:** on-device re-check of the curated positives, 16 of 16 (`docs/evidence/runs/2026-11-29-p87-curated-recheck.json`, `docs/evidence/p87/recheck.md`). Impeccable critique 27/40, with fixes, in `docs/design/p87-camera-picker.md`.
