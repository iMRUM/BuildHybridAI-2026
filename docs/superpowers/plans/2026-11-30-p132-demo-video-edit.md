# P132 Demo video edit — plan (compact, deadline run)

> Executed natively in one session (deadline 22:00 UTC). Spec: `docs/superpowers/specs/2026-11-30-p132-demo-video-edit-design.md`.

**Goal:** a ≤3:00 1080p MP4 with the three showcases, one AI voice, intro and end card, plus an ffmpeg-only safety-net cut built in parallel (owner asked).

## Global constraints
- ≤3:00, English, no third-party logos or unlicensed media; owner does not record: narration is Gemini TTS only.
- Generated media canonical copies in `assets/generated/P132/` with `LICENSES.md`.

## Review focus
- Blurred loop frame in the hybrid take around 1:49.5-1:50.5 (hyb_d 6.5-7.5 s): brief, acceptable; check on the contact sheet.
- Narration line longer than its section: each WAV measured against its section.
- Labels clipping: stills checked.

## Tasks
- [x] 1. Bring P19's Remotion project to the branch (`git checkout <P19> -- video/`), `npm ci`.
- [x] 2. Narration: `video/prompts.json` (7 lines), `TTS_OUT=video/public/media/p132/vo python3 video/tts.py --force`; check durations fit sections (title 17, duck 58, cat 28, waves 30, end 15 s).
- [x] 3. Segments: `bash video/p132/extract.sh <takes>` → 16 clips in `video/public/media/p132/seg/`.
- [x] 4. Safety net (parallel agent): `bash video/p132/fallback.sh` → `video/out/fallback/hearthguard-demo-fallback.mp4` + contact sheet.
- [x] 5. Remotion composition `video/src/P132.tsx`, registered in `Root.tsx`; stills at 0:57 and 1:35 checked.
- [ ] 6. Render + loudnorm → `video/out/hearthguard-demo.mp4`; verify duration ≤180 s with ffprobe.
- [ ] 7. Contact sheet review (one frame per 6 s); `video/youtube.md`; LICENSES.
- [ ] 8. `/pick done P132`, land on master.
