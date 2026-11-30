# P115 — Showcase 1: phone becomes a camera, rubber-duck rule (short design)

Queue item: `docs/queue/items/P115-capture-phone-becomes-a-camera-rubber-d.md`. Date: 2026-11-30. Deadline: Devpost closes 2026-11-30 14:00 PT.

Chain instructions (keep these through the plan):
- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- When you reach `superpowers:finishing-a-development-branch`, run `/pick done P115` first.
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).

## Intent

The demo video's first showcase (spec §12): an Android phone joins the hub as a camera, the owner's rubber-duck clip is what it sees, a duck rule is made from the live suggestion, and it fires. The owner supplied the clip (`rubber_duck_demo.mp4`, 38 s, 1080p, silent; a hand picks the duck up at about 27 s) and has no time to film, so Claude does the whole capture.

## Gate (done before this doc)

Throwaway harness run (`tools/harness`, cloud path, prompt v5, gemini-3.5-flash-lite, rule "A rubber duck is on the floor"): 4 of 4 duck windows (1-26 s) matched at 0.99-1.0, 3 of 3 non-duck clips stayed quiet, $0.0103. Nano was `unavailable` in both Playwright's Chrome and the owner's Browser 1, so the on-device path is not yet checked.

## Approaches

- **A. Android emulator, camera fed by v4l2loopback (owner's pick).** `ffmpeg -re -stream_loop -1 -i clip -f v4l2 /dev/video10` feeds the `DuckCam` device; the Pixel 9 AVD starts with `-camera-back webcam<N>`. Real Android Chrome joins through the hub's pairing link (`adb shell am start -a android.intent.action.VIEW -d <link>`).
- B. Phone-sized desktop Chrome with `--use-file-for-fake-video-capture`. No sudo, but it does not look like a phone. Kept as the fallback if the emulator cannot see the virtual webcam.

## Design

- **Hub:** the hosted app on `hearthguard-2026`, in P19's signed-in hub profile (`.worktrees/P19/video/.profiles/hub`), 1920×1080, in app mode so no browser chrome shows. If that profile has Nano ready, the beat shows "on-device"; if not, the hub uses cloud vision under its consent and cap, and the narration says "Gemini" without claiming on-device for this beat.
- **Phone:** the emulator joins as a camera named "Hallway" (or the place the app proposes). Its camera shows the duck clip. Setup runs on the first 26 s, looped; for the take, the feed restarts from 0 so the hand picks the duck up at the end.
- **Beat (about 30-35 s on screen):** the phone joins and its tile appears on the hub, then the new-rule box shows the live suggestion naming the duck (fallback: type "a rubber duck is on the floor"), the rule is saved, and within one check (20-30 s, the waiting cut and captioned) the rule chip lights and the alert reads "rubber duck".
- **Recording:** ffmpeg x11grab of the hub window and the emulator window as two files, plus the pulse monitor for app audio; timestamps go in `video/takes/P115/marks.json`.
- **Narration:** one Gemini TTS line per shot in the P19 voice, from `video/transcripts/P115.md` (timed). If the Sprint 3 quota is gone, it is rendered on `hearthguard-2026` (a few cents); listed in `assets/generated/P115/LICENSES.md`.
- **Output:** `video/takes/P115/showcase1.mp4` (hub left, phone in a plain frame on the right, voice mixed in; gitignored), the transcript (committed), and a line in P19's item Log naming this file as its showcase 1 clip.
- **No names or emails on screen**; checked on a 1 fps contact sheet.

## Non-goals

No app changes. If the app blocks filming, report it instead of fixing it here.

## Left to the builder

Exact narration wording, window layout in the composite, the camera's name.
