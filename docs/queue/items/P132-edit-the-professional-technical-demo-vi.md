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
- Technical overlays: where each decision ran (on-device Nano vs cloud Gemini), the rule sentence, frames that left the device.
- Built on P19's Remotion project. 3:00 or shorter, English, no third-party logos or unlicensed media.

## Open question

Which of P19's edit pieces carry over unchanged, and what does each showcase's narration say?

## Done when

- A rendered MP4, 3:00 or shorter, in English, with the three showcases in the order above, narrated by one AI voice, plus intro and end card.
- Reviewed frame by frame (contact sheet) for legibility and no unlicensed media; ready to upload to YouTube with title and description.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.
- 2026-11-30: added by `/add` (owner). Supersedes P19 (dropped); reuses its parked branch.
