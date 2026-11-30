# P132 — Edit the professional technical demo video

Status lives in the index (`../README.md`), not here.

## Why

Judges may score from the video alone, and only the first 3 minutes count. It must read as a polished technical app demo.

## Sources

- Spec `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §3 (video and content rules), §12 (pitch, showcases)
- P131's takes and `video/transcripts/P131.md`
- P19's parked branch `P19-demo-video-items-p19-demo-video-md`: Remotion project in `video/`, `tts.py`, `render.sh`, `youtube.md`, parked spec `docs/superpowers/specs/2026-11-29-p19-demo-video-design.md`
- `assets/generated/` (P51 music beds), `assets/generated/LICENSES.md`

## Decided

- Order: the rubber-duck rule as "use your spare phone", then the cat on the counter, then dangerous vs calm waves. A short intro and an end card on P114's pitch.
- One AI narration voice (Gemini TTS via `tools/clipgen` or P19's `tts.py`, `gemini-3.8-flash-lite-tts`), listed as synthetic in `assets/generated/LICENSES.md`.
- **Duck showcase: cloud only and hybrid side by side** (owner, 2026-11-30): two panels of the same duck clip and rule, synced on "rule saved" and "rule fires" (timings in `video/transcripts/P115.md` and `video/transcripts/P131.md`), each labelled with where it decided ("Checked in the cloud" vs on-device match then "Cloud confirmed") and its frames-left-the-device count. Narration says what each trades: every frame to the cloud when Nano is missing, versus Nano on the laptop first and one frame to the cloud only to confirm.
- Technical overlays: where each decision ran (on-device Nano vs cloud Gemini), the rule sentence, frames that left the device.
- Built on P19's Remotion project. 3:00 or shorter, English, no third-party logos or unlicensed media.

## Open question

Which of P19's edit pieces carry over unchanged, and what does each showcase's narration say?

## Done when

- A rendered MP4, 3:00 or shorter, in English, with the three showcases in the order above (the duck as two side-by-side modes), narrated by one AI voice, plus intro and end card.
- Reviewed frame by frame (contact sheet) for legibility and no unlicensed media; ready to upload to YouTube with title and description.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.
- 2026-11-30: added by `/add` (owner). Supersedes P19 (dropped); reuses its parked branch.
- 2026-11-30: amended (owner, after P115): the duck showcase shows cloud only and hybrid side by side.
- 2026-11-30: done. Rendered `video/out/hearthguard-demo.mp4` (copy at the repo root as `hearthguard-demo-P132.mp4`; media gitignored): 2:19 (139.1 s), 1920x1080 30 fps H.264 + AAC, -14.2 LUFS. Order: title, duck cloud only vs hybrid side by side (P115 vs P131 takes, synced on join, typing, save, fire), cat with bark (hosted Try the demo), dangerous vs calm waves, end card (hosted URL, GPLv3). One Gemini TTS voice (`gemini-3.8-flash-lite-tts`, Kore; canonical WAVs and LICENSES in `assets/generated/P132/`), P51 `music-calm-a` bed. Remotion composition `video/src/P132.tsx` (P19's project, frame-exact `OffthreadVideo`); segments `video/p132/extract.sh`; one/two-frame recording glitches removed by `video/p132/deglitch.py`; `video/p132/scan.py` reports 0 glitches over all 4,170 frames (81 on the uncleaned fallback cut). Contact sheet reviewed: legible, no third-party logos. Owner reviewed four renders (fixed: TTS reading its style prompt aloud, render jitter, recording glitches, license on the end card) and approved for upload. Safety net (owner asked, built in parallel): `video/p132/fallback.sh` (ffmpeg only; stale narration, do not upload). Skills: Remotion official skills, digitalsamba toolkit `ffmpeg` and its contact-sheet/loudness review; skipped affaan-m `video-editing` (ElevenLabs/fal.ai) and HeyGen `video-edit` (plain ffmpeg). YouTube text: `video/youtube.md`. Spec `docs/superpowers/specs/2026-11-30-p132-demo-video-edit-design.md`, plan `docs/superpowers/plans/2026-11-30-p132-demo-video-edit.md`. Whole-branch review by a fresh reviewer skipped for the deadline (video tooling only, no app code).
