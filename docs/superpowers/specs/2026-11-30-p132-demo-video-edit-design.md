# P132 — Demo video edit (short design)

Item: `docs/queue/items/P132-edit-the-professional-technical-demo-vi.md`. Deadline: Devpost 2026-11-30 14:00 PT (22:00 UTC); the video must be rendered, uploaded and linked before then.

## Intent

A polished technical demo, 3:00 or shorter, that judges can score on its own: Hearthguard is a private AI camera built from phones you already own. Custom rules lead, and Gemini Nano runs on the laptop first, with the cloud only confirming.

## Approaches

- **Lean Remotion cut (chosen by owner).** Reuse P19's Remotion pieces (title and end cards, captions, fonts, loudness step) and lay out the trimmed takes with small overlay labels. ~35-40 min.
- ffmpeg-only cut: safest on time, plainer look.
- Full animated overlays per beat: best look, misses the deadline.

## Skills used (owner asked: the 3-4 most popular video-editing skills)

- Remotion official skills (`remotion-best-practices`, `remotion-render`): composition, `<OffthreadVideo>` trims, render.
- digitalsamba toolkit `ffmpeg`: transcode the takes to 1080p H.264 proxies, loudnorm, contact sheet; and its review routine (contact sheet + loudness/sync check).
- Skipped: affaan-m `video-editing` (needs ElevenLabs/fal.ai, outside the allowed stack) and HeyGen `video-edit` (plain ffmpeg, covered already).

## Cut (about 2:15)

| Time | Beat | Source | Overlay |
|---|---|---|---|
| 0:00-0:09 | Title card | P19 `TitleCard`, reworded | "Hearthguard · a private AI camera from the phones you own" |
| 0:09-1:05 | Duck, side by side | Left: P115 `hub_raw` (cloud only). Right: P131 `duck_hybrid/hub_raw`. Segments: phone joins, rule typed and generated, saved, fires; synced on "saved" and "fires" | Left: "Cloud only (no Nano) · every check goes to Gemini in the cloud". Right: "Hybrid · Gemini Nano on this laptop first · 1 frame to the cloud to confirm" |
| 1:05-1:32 | Cat on the counter | P131 `demo_cat_waves` (Try the demo, start), `demo_cat_bark` 0:10-0:20 with the bark audio | "Decided on this laptop · 0 frames left the device" and "Bark plays on the device that saw it" |
| 1:32-2:05 | Dangerous vs calm waves | P131 `demo_cat_waves` ~0:40-0:52 and a later hold showing North beach still quiet | "Same rule, two cameras" · "Nano → Cloud confirmed" · "Calm waves: stays quiet" |
| 2:05-2:15 | End card | P19 `EndCard` | `hearthguard-2026.web.app` · "Try the demo, no login" · Built with Firebase AI Logic |

Narration: one Gemini TTS voice (`tts.py`, `gemini-3.8-flash-lite-tts`, billed on `hearthguard-2026`), one line per beat, written to fit each beat. Music: P51 `music-calm-a.mp3` ducked under the voice. Both are listed in `assets/generated/LICENSES.md` under `P132`. Captions are burned in from the narration lines (English).

Builder's calls: exact trim points (from the P115/P131 transcripts; avoid the blurred loop frame around 1:49.5-1:50.5 in the hybrid take), label styling, voice name.

## Done when

- `video/out/hearthguard-demo.mp4`, ≤3:00, 1080p, English, three showcases in order with the duck as two side-by-side modes, one AI voice, intro and end card.
- Contact sheet reviewed (legible, no unlicensed media or third-party logos); `video/youtube.md` holds the title and description.

## Session lines

- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute <spec path>` in place of `superpowers:writing-plans`.
- When reaching `superpowers:finishing-a-development-branch`, run `/pick done P132` first.
