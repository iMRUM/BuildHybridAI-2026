# P51 — Generated media for the video (and why not the UI)

Item: `docs/queue/items/P51-generated-media-for-the-video-and-ui.md`. Date: 2026-11-22.
Owner said "go ahead with your recommendations"; every choice below is the session's call unless marked as the owner's.

Chain lines (keep):
- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- When reaching `superpowers:finishing-a-development-branch`, run `/pick done P51` first, which closes the item and then finishes the branch.
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute <spec path>` in place of `superpowers:writing-plans`.

## Intent

Use the free quota on `fbailogic26vrt-3058` (until Mon 2026-11-23 23:59 PT) to make media the demo video (P19) would otherwise have to film or license. The video will be cut later, after P43. This item only stocks the shelf.

## Goals

1. **B-roll**: short silent shots that support the story without being it. "The house while you're away" (lamp-lit empty living room at evening, a quiet kitchen with a pan on a lit hob and nobody there, a front door closing from the inside with no person visible, a phone face-down buzzing on a café table, night exterior of an ordinary house with one window lit). 6 shots, 2 seeds each, 8 s, 16:9, 720p, no audio (clipgen `video` kind).
2. **Music beds** (biggest licensing gap in any video): instrumental tracks made with Lyria on Vertex AI (`lyria-002`, about 30 s per call): "warm, calm evening" ×2, "tension, building" ×2, "resolve, hopeful" ×2. Several 30 s pieces can be crossfaded in the edit.
3. Kept set in `assets/generated/` (b-roll as mp4, music as mp3 192k), each with its prompt, model id, seed and date in `assets/generated/prompts.json`, and listed as synthetic in `assets/generated/LICENSES.md`.

## Non-goals and anti-goals

- **No UI illustrations.** `docs/design/brief.md` §1 bans photos/stock imagery and says empty states use drawn SVG. Raster output would break Lamplight. P40's Log records this decision.
- **No voiceover.** P19 has no script yet and cannot have one before the quota ends (its deps P13/P14/P34/P43 are open). The narrator (owner or TTS on `hearthguard-2026`) is P19's call.
- Anti-goal: generated media standing in for the friend's-house story or the cat (owner, settled). No shot shows fire spreading, a person in danger, a recognisable face, readable text, a screen with content, brands or logos.

## Approaches

- **A, picked: video kit only (b-roll + music beds).** It fills the two things a video needs that real footage and screen capture don't, inside the brief.
- B: also raster UI illustrations. Rejected: it conflicts with the design brief.
- C: also a TTS draft voiceover. Rejected: there's no script yet, and TTS stays cheap after the deadline anyway.

## How

- `tools/mediagen/` holds `prompts.json` (entries with `kind` `video` or `music`), `generate.py` (imports `tools/clipgen/generate.py` for the `video` kind and adds a `music` kind that calls Vertex `lyria-002:predict` and writes WAV→MP3), and a README. It reuses clipgen's deadline guard (refuses after 2026-11-23 23:59 PT unless `--i-know-its-billed`), the dry run and the skip-existing behaviour. Offline tests use a fake curl like `generate.test.sh`. `tools/clipgen` is not edited (P45 owns it).
- Generation runs on the LAN Pi (memory: heavy generation on the Pi), with raw outputs in `tools/mediagen/.out/` there (gitignored), using the same token/SSH approach as P45's `sync.sh` (env vars only, never committed). If the Pi path costs more than about 30 minutes to wire up, running on the laptop is acceptable: the total is about 12 clips plus 6 tracks, roughly 40 MB.
- Review: contact sheets (ffmpeg, 1 fps) for every b-roll clip, checked by the session for faces, text, logos and screens; the music gets a listen-through by the owner. **The owner picks the kept set** (memory: owner reviews generated clips first). Only kept files go into `assets/generated/` (target ≤ 30 MB in git).
- `assets/generated/LICENSES.md`: one row per file: file, "synthetic, generated", model id, date, prompt id. P19's and P40's item Logs point to the folder.

## Left to the builder

The exact prompt wording (keep it brand-free and text-free; reuse clipgen's negative prompt); Lyria's request shape (verify against the Vertex docs: `instances[].prompt`, `negative_prompt`, `seed`, base64 WAV in `predictions[].bytesBase64Encoded`); the ffmpeg encode settings.

## Done when

The owner's kept set is in `assets/generated/` with `prompts.json` and `LICENSES.md`; `tools/mediagen` tests pass offline; P19's and P40's Logs point to it (P40's records "no UI rasters, per brief").
