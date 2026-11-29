# P87 demo camera picker: design notes (Impeccable)

Spec: `docs/superpowers/specs/2026-11-29-p87-demo-camera-picker-design.md`. Code: `web/src/demo/DemoCameraPicker.tsx`, `web/src/demo/demo.css`.

## Direction

- **Mode: Operate.** A judge completes one task: choose what the demo watches, then start. Scanability and a one-tap Start beat expression.
- **World: inherited.** Lamplight, "Reading lamp" (`docs/design/brief.md`). Always dark like the other first screens (`isAlwaysDark` and the `index.html` script include `/demo/cameras`). Literata for the page heading, group headings and card titles; Atkinson for everything else. No new tokens.
- **Structure (owner picked "Picture tiles", 2026-11-29, over compact rows).** Each card leads with its own first clip, **playing** (muted, looping; owner, 2026-11-29: "the cards in the chooser should show the videos running, not still images"), so judges see each scene live before they choose. This is an owner exception to brief §5 ("only awake things move") for this screen. Under `prefers-reduced-motion` the cards hold a still from 1 s in. Impeccable's concept round was skipped: the brainstorm had already fixed the structure (groups, toggle cards, action bar), and only the card layout was open, so that went to the owner as one question.

## Decisions

- Cards are real toggles (`button` with `aria-pressed`). Selection is the lamplight border, a faint amber wash and a filled check. Nothing glows, because glow means *awake* (brief §1). Unselected stills sit at 62% opacity and come up on hover, so the selected set reads at a glance.
- Audio cards (baby, smoke alarm, chainsaw) show a drawn waveform in lamplight instead of a still: no photo for a sound. Cards with no clip published yet show "Clips still generating".
- The tag's words carry the app's meaning colours: "On-device" in teal, anything "cloud" in blue, the rest muted. Calm cards read "Should stay quiet".
- **Contrast pairs lead their group** and span two columns under one caption: "Same rule, two scenes: one should alert, one should stay quiet." That keeps each pair side by side at every width (4 columns → 2 → 1) without a frame around them (no nested cards).
- A sticky action bar holds Select all and Clear (link buttons), the above-6 note (live region) and the primary action "Start with N cameras" ("Show N cameras" when changing; "Pick a camera to start" at 0, disabled).
- Motion: transform and opacity only (brief §5, enforced by `hubCss.test.ts`), 150–200 ms, none under reduced motion.
- The empty demo hub's action is now a "Pick demo cameras" link, and "Restart the demo" opens the picker for the fresh guest.

## Critique

Recorded after the Impeccable critique pass (Task 6).
