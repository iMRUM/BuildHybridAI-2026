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

## Critique (Impeccable, 2026-11-29)

Method: dual-agent (A: design review, B: detector + browser measurements), on the local build (emulators) at 1440x900 and 390x844.

- **Heuristics (A): 27/40** (status 3, real world 3, control 2, consistency 2, error prevention 3, recognition 3, efficiency 3, aesthetic 2, recovery 3, help 3). Specificity: authored for Hearthguard (Literata, lamplight selection, meaning-coloured tags, drawn sound art, the contrast pairs); the 4-column grid with a sticky bar is the stock part.
- **Detector (B):** 0 findings in `DemoCameraPicker.tsx`, `HubScreen.tsx` and `demo.css`. The URL scans could not reach the picker without a guest session (they scanned sign-in instead). Browser measurements: text contrast 7.1:1 or better on every card text; all targets at least 44 px; focus ring on all 14 cards; off-screen card videos do not play.

Fixed in this pass:
- **P1: the phone scrolled sideways 4 px.** The sticky bar's negative margin was dropped (scroll width now 375 in a 390 viewport).
- **P1: the sticky bar took about 25% of a phone screen and let card text show through.** The bar is now solid `--bg`, and on the phone the links and Start share one row with the note above (120 px).
- **P2: the tags did not lead with where the check runs.** Every tag now starts with "Cloud-checked" (blue) or "On-device" (teal): audio cards read "Cloud-checked · audio"; the den "Cloud-checked · softer alert"; lab, classroom and hillside "On-device · custom rule"; calm cards "Should stay quiet · cloud-checked".
- **P2: "Change cameras" had no way out.** It now offers "Back to the hub" without applying anything.
- **Minor: the pair caption was repeated word for word, and the unselected check ring was faint over bright clips.** Each caption now names its rule ("Creek flooding: one rule, two scenes…"), and the ring has a darker backing.

Kept, with reasons:
- **All cards play,** not only the selected ones (the critique's P2). The owner asked for running cards, and Chrome pauses off-screen muted videos, as B measured.
- **The default stays the four home cameras.** The owner approved it. The critique suggests adding one contrast pair; that is an owner question.
- **Not changed:** the burned-in "CAM 01 · SHORELINE" text in one waves clip (it is in the source clip), the 14 Tab stops before the bar, and the "Science & outdoors" name.

## Change after the hosted check (2026-11-29)

- **The "Creek, calm day" card is dropped,** so the picker has 13 cards and one contrast pair (waves).
- **Why:** through the app's real cloud check, the flood rule confirmed calm creek clips on and off. `n2-2` was confirmed first, and after it was removed, `n2-7` was confirmed on one run and said no on another. A calm card that alerts is the spec's top anti-goal.
- **Existing households:** a household that still has the camera loses it on its next apply (`RETIRED_DEMO_IDS`).
- Evidence: `docs/evidence/p87/recheck.md`, `docs/evidence/p87/hosted.md`.

## P125: "Start here" and this device's camera (2026-11-30)

Spec: `docs/superpowers/specs/2026-11-30-p125-demo-own-camera-design.md`. Code: `web/src/demo/OwnCameraCard.tsx`, `web/src/demo/DemoCameraPicker.tsx`, `web/src/demo/demo.css`.

Owner decisions:
- A "Start here" section leads the picker with the video's scenes: this device's camera (only when the device has one), dangerous and calm waves, and cat on the counter. The three clip cameras are the new default selection; **this supersedes "the default stays the four home cameras"** above.
- This device's camera is never ticked by default; ticking it is the one thing that asks for camera permission. It stays first in the row even without Nano.
- A demo guest gets 10 cloud frames a day for the clip cameras and 10 for their own camera (Remote Config `cloud_guest_clip_frames`, `cloud_guest_own_frames`).

The card: a drawn camera in lamplight (like the sound cards' waveform) until it is opened, then the live camera itself in the same frame. The live feed keeps running under reduced motion: it is the camera, not decoration. Tag: teal "On-device" with Nano, blue "Cloud-checked · 10 frames a day" without; blank until the Nano probe answers.

### Critique (Impeccable, 2026-11-30)

Method: dual-agent (A: design review, B: detector + browser), local build on emulators, fake camera, 1440x900 and 390x844. Heuristics 26/40. Detector: 0 findings in the P125 files.

Fixed in this pass:
- **P1: the card did not say what it catches.** Rule line now "Your room, live. Watched for fire and falls; add your own rule in the hub."; the intro no longer says every camera plays clips when the own camera is offered.
- **P1: the guest budget was invisible.** Without Nano, one line under "Start here" names both budgets; the tag says "10 frames a day".
- **P2: the status line shifted the layout and sat inside the button.** Asking and blocked now show over the poster (no height change), are read out from a separate status region the card points to with `aria-describedby`, and the card wears the lamplight border while asking. The bar note says "Waiting for camera access…" while Start waits.
- **P2: the showcase row did not line up.** Pair captions moved under the group heading; on a phone the own card and the showcase's last card span the full width.
- **P3: vague blocked copy.** "Camera blocked. Allow it from the icon in the address bar, then tap here again."
- **Banner copy (hub):** says the clips or the camera are paused until midnight, and what is still checked.

Kept, with reasons:
- The camera card leads the row without Nano too (owner).
- No preset rule for the own camera (spec non-goal); the card points to the hub's rule writer instead.
- Not changed: "Clips still generating" on the dark poster is 2.4:1 (P87, `demo.css` `.demo-card-pending`); the burned-in "CAM 01 · SHORELINE" text in the waves clip; this note's "always dark" line above is out of date (the picker follows the system theme since P90).
