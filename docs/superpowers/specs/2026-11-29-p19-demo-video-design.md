# P19 — Demo video (design)

Queue item: `docs/queue/items/P19-demo-video.md`. Date: 2026-11-29. Deadline: Devpost closes 2026-11-30 14:00 PT; the Sprint 3 quota (Vertex only) ends at the same moment.

Chain instructions (keep these through the plan):
- When you reach `superpowers:finishing-a-development-branch`, run `/pick done P19` first, which closes the item and then finishes the branch.
- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute docs/superpowers/specs/2026-11-29-p19-demo-video-design.md` in place of `superpowers:writing-plans`.

## Intent and why

Judges may score from the video alone, and only the first 3 minutes count (spec §1, §3). The video has to carry all four criteria by itself: a real problem (the friend's house), a working hybrid build (Nano first, cloud only when something is probably wrong), a coherent product, and a non-obvious use (custom rules, voice check-in).

**The owner's call (2026-11-29): Claude generates everything; the owner only signs in twice and uploads to YouTube.**

## Goals

- One MP4, 1920×1080, 30 fps, **2:45 target, 2:55 hard maximum**, English narration, burned-in English captions, plus a sidecar `.srt`.
- It shows, from the real hosted app on `hearthguard-2026` with real Firebase AI Logic calls:
  1. Unattended fire: trigger, on-device Nano check, cloud confirmation, the alert on the main contact's phone, the siren, and, after 60 s with nobody acknowledging, escalation to the backup contact's phone.
  2. The cat on the counter: a plain-English rule written in the rule writer, the match, and the bark playing.
  3. The fall: on-device then cloud, the spoken "Are you OK?", about 10 s of silence, "No answer", and the backup pushed at once.
  4. The on-device vs cloud counter and "frames that left the home" (the ⓘ on the Events card).
- A YouTube title, description and chapter list in `video/youtube.md`, ready to paste.

## Non-goals

- No Android system notification banner (the phones are browser windows). The in-app alert is what we show.
- No new app features. If something in the app blocks filming, it is reported, not fixed here (a new queue item).
- No voiceover by the owner, no real footage.

## Anti-goals (a failure even if it plays)

- Over 3:00, or the fire not first.
- Anything faked as app behaviour: every UI shot is a real recording of the hosted app. Edits only cut waiting time, and a caption says so ("60 seconds later").
- Any third-party logo, trademark, unlicensed media, real name, email, household id, token or URL with secrets on screen. Browser chrome (tabs, address bar, extensions) is never visible: pages are captured in app or kiosk mode.

## Constraints

- Hackathon rules (spec §3): English, ≤3 min, shows the project working on Web (Chrome), no third-party logos, licensed media only.
- Generated assets go in `assets/generated/P19/` with `LICENSES.md` ("Synthetic (generated)", model, date, prompt). Heavy generation (Veo) runs on the Pi via `tools/mediagen/pi.sh` / `tools/clipgen` patterns; the laptop does capture and the ffmpeg edit.
- Quota: Veo and Gemini TTS on `fb-ailogic26vrt-3323` before 2026-11-30 14:00 PT. App calls during filming are billed on `hearthguard-2026` (small; per-household caps apply).
- The look is frozen (P43/P78). Film the current hub (P83 parked).
- Nano: the hub window must be a Chrome with the on-device model available, or the "on-device" beat cannot be filmed honestly.
- The demo needs the hub started at least 2 min before the fire scene (P05 start floor), or the first fire is "people present".

## Approaches

- **A. Record the real hosted app, phones as phone-sized browser windows (chosen by the owner).** The hub at 1920×1080 in the owner's signed-in household. Two phone-sized windows: the main contact (the owner's account, joined by the hub's sign-in QR link, no Google sign-in) and the backup (the lab account `devstar3323`, a secondary member through an invite). They are composited beside the hub in a plain, unbranded phone frame. Generated narration, captions, music and b-roll. Most convincing; needs two sign-ins from the owner.
- B. Guest "Try the demo" only. No sign-in, but the guest household has no phones and no backup contact, so push, escalation and check-in could only be simulated or described. Misses three *Done when* beats.
- C. Mostly generated scenes with short UI inserts. Fast, but does not show the project working; fails the rules.

## Accounts and household (decided)

- **Main contact / hub:** the owner's Google account, signed in once by the owner in a dedicated browser profile the capture tooling reuses (`video/.profiles/hub`, gitignored).
- **Backup contact:** the lab account `devstar3323`, signed in once by the owner in a second profile (`video/.profiles/backup`), invited from the hub's household screen and accepted as `secondary`. It is removed from the household after filming (the account is revoked after 2026-11-30 anyway).
- **Main contact's phone window:** joins through the hub's QR / sign-in link in a third profile (no Google sign-in).
- **Names on screen:** before filming, check what the alert and household screens show for each member. Any real name or email is replaced by a display name the app allows (e.g. "Alex" and "Sam"), or blurred/cropped in the edit if the app has no display-name setting. Checked frame by frame in the final review.
- **Clean history (owner, 2026-11-29):** delete the household's old events (and their snapshots/clips) before filming, so the ⓘ counters start near zero and read clearly. List what will be deleted and how (Firestore paths, Storage prefixes) before deleting; never touch other households.
- The fall check-in runs on the hub (the fall camera is a video-file source on the hub), so "Are you OK?" is spoken by the laptop.

## Script and shot list (target timings)

Narration is written to fit; the builder may tighten wording, not change beats.

| # | Time | Picture | Narration (draft) |
|---|---|---|---|
| 1 | 0:00-0:22 | Generated b-roll: a house at night with one window lit, an empty lamplit room, a pan on a lit hob, the front door closing. Music: tension bed. | "A friend of mine lost their home to a fire that started while nobody was in the room. A smoke alarm only helps if someone is there to hear it. So I built Hearthguard." |
| 2 | 0:22-0:38 | Title card (logo + "Hearthguard"), then the hub with its cameras, the two phone windows sliding in. | "It turns a laptop and the phones you already own into a private home monitor. Gemini Nano watches on the laptop, for free and offline. The cloud is only asked when something is probably wrong." |
| 3 | 0:38-1:12 | Fire: Living room tile, trigger, badge "Checking on this device" → Nano verdict → cloud confirmation. Main phone window shows the alert; siren plays. Caption "60 seconds later, nobody answered". Backup phone window gets the escalation; the alert names who was reached. | "Fire, and nobody has been in the living room for two minutes. Nano looks at one frame on the laptop; only then does one frame go to Gemini in the cloud to confirm. My phone gets the alert and the siren sounds. Nobody answers, so a minute later it escalates to my backup contact." |
| 4 | 1:12-1:45 | Cat: Rules → + New rule, type "When the cat is on the kitchen counter, bark", Generate, the draft card, Save. Kitchen tile: cat jumps up, the rule chip lights, the bark plays; the cat leaves the counter. | "Rules are plain English. Nano turns this sentence into a rule, and the bark plays on the device that saw the cat. No cloud needed." |
| 5 | 1:45-2:18 | Fall: Hallway tile, on-device then cloud confirm; the laptop asks aloud "Are you OK? Say 'I'm fine' if you don't need help"; ten seconds of silence (cut to ~4 s with a caption "10-second wait shortened"); "No answer"; the backup's phone is pushed immediately. | "When someone falls, Hearthguard asks out loud. No answer, so it doesn't wait the minute: the backup is told right away." |
| 6 | 2:18-2:40 | Events card ⓘ: on-device vs cloud decisions, frames that left the home. Two honest claims as on-screen text (from the knowledge log). | "Every decision shows where it ran. Most never leave the laptop, and video leaves the home only when something is probably wrong." |
| 7 | 2:40-2:52 | End card: "Try the demo — no login" + the hosted URL, "Built with Firebase AI Logic", "Open source, Apache-2.0". Music: resolve bed. | "Try it yourself — no login needed." |

Honest claims available (knowledge log): "on Gemini Nano, 45 of 46 graded digest and Ask answers pass"; "71 graded cases; the cloud fallback passes 70 of 71"; "if no phone has alerts on, the hub and the alert say so"; "when only some backups get the alert, Hearthguard names who was reached and who wasn't". Use at most two; the builder picks the ones the shots support.

## Media

- **Camera clips for filming:** the hub's sources are video files: `assets/demo/fire-unattended.mp4` (Living room), `fall-hold.mp4` (Hallway), and a cat clip for the Kitchen. The cat beat needs the cat to **leave the counter** after the bark: generate one Veo clip (cat jumps up, sits ~10 s, leaps down) on the quota, lengthened as `assets/build.sh` does, and use it as the Kitchen source. The bark is real; the leap is timed by the footage, and the video does not claim the bark caused it in a way the clip cannot show (narration says the bark "plays", the picture shows the cat leaving).
- **B-roll and music:** P51's `assets/generated/P51/` (house night, living lamp, kitchen hob, door close, hallway dusk; tension/calm/resolve beds). Generate up to two more b-roll shots only if the opening needs them.
- **Narration:** Gemini TTS on the quota (the model P49/P98 use; one calm English voice), one file per beat, canonical copies in `assets/generated/P19/`.
- **Captions:** generated from the narration text and its per-beat timings (SRT), burned in with ffmpeg; also delivered as `.srt` for YouTube.
- All generated files listed in `assets/generated/P19/LICENSES.md`.

## Recording plan

- **Capture:** Playwright driving Chrome (channel `chrome`, persistent profiles above), one context per role. Hub at 1920×1080, phones at 412×915. Record video per page (Playwright `recordVideo`) or, if Playwright's recording misses audio or drops frames, run headed Chrome under Xvfb with a PulseAudio null sink and record with `ffmpeg -f x11grab` + `-f pulse`. **App audio (siren, bark, "Are you OK?") must be captured or re-laid in the edit from the same source files** (`assets/sounds/siren.mp3`, `bark.mp3`, and the check-in's spoken question recorded from the hub), aligned to the on-screen moment.
- **Run order:** start the hub ≥2 min before the fire. Fire → wait out escalation (60 s + sweep) → cat → fall + check-in (the hub mic hears silence) → open ⓘ. Retakes are fine; each take is a real run.
- **Phone push permission:** the phone windows are granted notifications; if FCM web push does not deliver to Playwright Chrome, the alerts view (live Firestore) is what's shown, and the hub's "No phone got this alert" line must not be on screen in the take used. If the alert flow requires a push-capable device to count as "reached", that is a blocker to report before editing.
- **Nano check:** before filming, confirm the hub profile has the on-device model ready (the badge says on-device). If it cannot be made ready in a Playwright-driven Chrome, film the hub in the owner's own Chrome via screen capture instead and tell the owner.

## Edit

- **Tooling (owner, 2026-11-29: "research popular video editing skills and use whatever fits"):** the edit is a **Remotion** composition in `video/` (React + TypeScript, like the app), built with Remotion's official agent skills (`remotion-dev/skills`, installed globally: `remotion-best-practices`, `remotion-captions`, `remotion-render`, ...). Capture follows the Claude Code Video Toolkit's `playwright-recording` skill; ffmpeg work (probe, trims, loudness, contact sheets) follows its `ffmpeg` skill. Remotion's licence is free for individuals, which this entry is.
- Everything is reproducible from the raw takes, the per-take marks Playwright writes, and `video/script.json` (beats, narration, captions).
- Layout for beats 3-5: hub scaled to the left ~70 %, the two phone windows in plain rounded-rectangle frames on the right, labelled "Main contact" and "Backup".
- App audio (siren, bark, the spoken check-in question, which is the browser's `speechSynthesis`) is captured for real during each take from the system audio monitor (`ffmpeg -f pulse -i <sink>.monitor`), since Playwright's recording has no audio, and aligned by the take's marks. Fallback if capture fails: siren and bark from `assets/sounds/`; the question is then shown as an on-screen caption only, never re-voiced.
- Music ducks under narration. Loudness normalized to about −14 LUFS (ffmpeg `loudnorm` after the Remotion render).
- Outputs (gitignored, large): `video/out/hearthguard-demo.mp4`, `video/out/hearthguard-demo.srt`. A contact sheet is committed for review.

## Verification

- `ffprobe` duration ≤ 2:55; 1920×1080; audio present.
- Each *Done when* beat located by timestamp in `video/review.md`.
- Frame-by-frame scan (contact sheet at 1 fps) for names, emails, browser chrome, logos.
- The owner watches it once before uploading.

## Owner steps

1. Sign in with their own Google account in the hub profile window Claude opens.
2. Sign in with the lab account in the backup profile window.
3. Upload `video/out/hearthguard-demo.mp4` to YouTube as **Public**, paste `video/youtube.md`, add the `.srt`, and give Claude the link (for P20).

## Calls made after the builder check (Claude's, owner may override)

- **Push in the phone windows:** all three roles run in **headed** installed Chrome (channel `chrome`, under Xvfb if needed), not headless, so FCM web push can register. The escalation counts a backup as unreached when no device has a push token (`functions/src/escalate.ts`), so before filming verify each phone profile holds a token (the alerts switch is on and the hub does not say "No phone got this alert"). If push cannot register in Playwright-driven Chrome, stop and tell the owner; do not film a "not reached" take.
- **Nano fallback:** if the on-device model is not ready in the hub profile, Claude launches the installed Chrome with that persistent profile in app/kiosk mode and lets the model download (minutes); no owner keyboard time beyond the sign-ins. Browser chrome never shows.
- **Schedule:** owner sign-ins as soon as the spec is approved; Veo cat clip and TTS narration generated first (quota ends 2026-11-30 14:00 PT); final MP4 ready for the owner's review by **2026-11-30 10:00 PT**, leaving four hours for upload and P20.
- **Repo link:** `video/youtube.md` links the GitHub repo and the end card says "Open source, Apache-2.0". The repo stays private until P20 flips it public at submission (memory: repo private until submission); judges watch after that.
- **Escalation timing:** the sweep runs every minute, so the real wait is 60-120 s; the caption says "A minute later, nobody answered" over a cut.

## Left to the builder

- Exact narration wording within each beat; the TTS voice.
- Playwright vs Xvfb+ffmpeg capture; how app audio is captured or re-laid.
- Which honest claims go on screen; which b-roll shots.
- File layout under `video/`.
