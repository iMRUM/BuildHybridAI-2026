# P74 — Boxes in event snapshots and alerts

Status lives in the index (`../README.md`), not here.

## Why

P72 draws Gemini's boxes on the hub only. The phone that gets the alert, and the alerts view, show the snapshot with no boxes. So the person who has to act sees less than the hub did: they don't see where the flame is, or who is in the room. Keeping the boxes with the event would carry the same evidence to the alert.

## Sources

- `docs/superpowers/specs/2026-11-23-p72-bounding-box-overlay-design.md`: Non-goals ("boxes in event snapshots, alerts or Firestore … a follow-up item can add them"), and the box model.
- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §5.3 (inference router) and §10.5 (evidence and the judge's path).
- `web/src/inference/cloud/boxes.ts` (`Box`, 0..1000 `box_2d`), `web/src/inference/router/router.ts` (`confirm`, `write`, `snap`), `web/src/ui/alerts`, `firestore.rules`.
- `docs/queue/knowledge-log.md`: the P72 and P24 entries.

## Decided

- Owner, 2026-11-23: queue it as a follow-up to P72.
- Boxes still come only from cloud calls that already run. No extra calls, and Nano never draws boxes (P72 spike).

## Open question

- Do boxes travel always, or only when the hub tile's toggle is on? Making them always travel would change the off path P72 kept byte-for-byte.
- Where are boxes stored: on the event doc's cloud verdict (needs a `firestore.rules` change), or alongside the snapshot?
- Do the frame the boxes belong to (the newest confirm frame) and the uploaded snapshot frame match?

## Done when

- A confirmed fire event's alert, on the phone and in the alerts view, shows its snapshot with the cloud's labelled boxes lined up.
- Rules tests cover the new field.
- No extra cloud calls, shown by a router test.
- Deployed to `hearthguard-2026` and seen on the Pixel.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- **2026-11-23, done.** Spec `docs/superpowers/specs/2026-11-23-p74-boxes-in-alerts-design.md` (see its Amendment); plan `docs/superpowers/plans/2026-11-23-p74-boxes-in-alerts.md`. Session `a79c19a6-e8fb-4204-b3ee-2cc3c2635e8c` (not dispatched).
  - **What changed:**
    - When a hub tile's **Show boxes** is on, the cloud boxes from the confirm or cloud-vision call that already runs are written onto the event's cloud verdict (`cloud.boxes`), in the verdict write that already happens.
    - With the toggle off, nothing changes.
    - The alert page draws the boxes over the snapshot, with "Boxes from the cloud check" under it.
  - **Open questions answered:**
    - Boxes travel only when the toggle is on (owner).
    - They are stored on the cloud verdict (owner).
    - The box frame and the snapshot frame are the same frame (`c.jpeg`, the confirm's last frame).
  - **Ruling, boxes stored as one string:** the format is `"<r|p>|label|y0,x0,y1,x1"`, up to 8 joined by `;`, checked by one regex in `firestore.rules`.
    - The event rules already sit near Firestore's limit of 1000 expressions per request, and one box stored as a map went over it on update.
    - Labels drop emoji: 8 emoji labels also went over the limit.
    - The encode and decode code is in `web/src/rules/boxCodec.ts`.
  - **Tests:**
    - Unit: 1821 passed, plus 1 expected fail (`npm --prefix web test`).
    - Rules emulator: 174 passed (`vitest run test/ --no-file-parallelism --hookTimeout 60000` under `emulators:exec`). The 60 s hook timeout was needed because the machine was at load ~28.
    - The router tests show the same number of cloud calls with the toggle on and off, and today's verdict and events with it off.
  - **Final review:** a fresh reviewer found 0 Critical and 2 Important issues, both fixed with tests:
    - rules tests for the later updates on an event with boxes (snapshot path, clip path, a primary ack, a secondary ack);
    - label cuts that could split an emoji.
  - **Deferred minors:**
    - no router test for two rules matching one cloud-vision frame, nor for a dismissed confirm with boxes;
    - the overlay's aria-label repeats the visible caption;
    - the snapshot `<img>` is duplicated in both branches;
    - zero-padded coordinates are accepted on read.
  - **Deployed:** rules and hosting from this branch to `hearthguard-2026`.
  - **Live check:** the fire clip on the hub with the toggle on gave an unattended-fire event, confirmed in the cloud. The alert page shows a `fire` box around the burning tree on the laptop and on the Pixel 7a (Chrome, signed in as iMRUM, URL opened over adb, since push is off on that phone). Evidence: `docs/evidence/p74/` (`pixel-alert-boxes.jpg`, `alert-page-laptop.jpg`, `alert-snapshot-boxes-zoom.jpg`).
  - **Cost:** 2 billed cloud confirms on `hearthguard-2026`, one for the people-present fire event and one for the unattended fire.
  - **Also fixed:** `.snapshot img` gets `height: auto`. The `height=720` attribute had stretched snapshots on narrow screens.
