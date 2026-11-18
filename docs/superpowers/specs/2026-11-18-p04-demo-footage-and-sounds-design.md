# P04 Demo footage and sounds (short design)

Queue item: `docs/queue/items/P04-demo-footage-and-sounds.md`. Project spec: `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §3, §5.1, §7.

> **Chain instructions.** You are already in this item's isolated worktree (`.worktrees/P04`). Do not create another worktree (skip `superpowers:using-git-worktrees`). When reaching `superpowers:finishing-a-development-branch`, run `/pick done P04` first, which closes the item and then finishes the branch. Turbo: once the user approves this spec, invoke `super2powers:plan-execute <this spec's path>` in place of `superpowers:writing-plans`.

## Intent

A licence-clean library of clips and sounds, used in three places: as a "video-file camera" on the hub (Nano must actually recognise it), in the judges' Try-the-demo household (P14, hosted), and on screen in the YouTube video (P19). It is collected early because of lead time.

## Goals / non-goals / anti-goals

- **Goals:** every file listed in *Done when*. Each file has a clear licence. The total is under 50 MB. The library is reproducible from a script.
- **Non-goals:** the playback code (the P07 video-file source), the final video edit (P19), sound actions (P12).
- **Anti-goals:** any file whose licence doesn't clearly allow public redistribution. Visible logos, brands or trademarks. Identifiable bystanders.

## Approaches

- **A. Free licences only (chosen by the owner):** CC0, or CC-BY with attribution, from Wikimedia Commons, Freesound, and YouTube videos marked Creative Commons. Tones are generated with ffmpeg. *Why:* every file can live in the public repo and on Hosting without question.
- B. Add Pexels/Pixabay: a bigger library, but their terms forbid redistributing the raw files, which is a grey area in a public repo. Rejected.
- AI-generated clips: undercut the "real home" story. Rejected.

## Decided

- Approach A. The owner prefers existing footage and **films only what A can't supply**. A staged fall is the most likely gap. The cat on the counter is filmed by the owner, as already decided.
- Fire is never lit indoors for real. A safe candle or fireplace filmed by the owner is the fallback for the "attended" fire clip.

## Library (builder's call on exact sources)

| File | Content | Source plan |
|---|---|---|
| `assets/demo/cat-counter.mp4` | Cat on a kitchen counter | Owner films it |
| `assets/demo/fall.mp4` | Person falls and stays down | CC search; owner films if nothing fits |
| `assets/demo/fire-unattended.mp4` | Fire or smoke indoors, nobody in frame | CC search |
| `assets/demo/fire-attended.mp4` | Flame with a person present (contrast case) | CC search; owner's candle or fireplace as fallback |
| `assets/demo/smoke.mp4` (optional) | Smoke build-up | CC search |
| `assets/demo/baby-crying.mp3` | Baby crying, about 10 s | Freesound CC0/CC-BY |
| `assets/demo/smoke-alarm.mp3` | T3 smoke-alarm beep pattern | Generated (3.1 kHz tone, ffmpeg) or Freesound CC0 |
| `assets/sounds/bark.mp3` | Dog bark | Freesound CC0/CC-BY |
| `assets/sounds/siren.mp3` | Siren sweep | Generated (ffmpeg) |
| `assets/sounds/clap.mp3` | Hand clap | Freesound CC0/CC-BY |
| `assets/sounds/chime.mp3` | Gentle chime | Generated (ffmpeg) |

**Formats (my call):**
- **Video:** H.264 MP4, 720p at most, 10–20 s, loopable, no audio track, about 1–4 MB each.
- **Audio:** MP3, mono, 44.1 kHz.
- **Why:** Chrome and video editors both play these, and they fit the 50 MB budget easily.

## Provenance and checks (my calls)

- **`assets/build.sh`** downloads each source by URL (yt-dlp or curl), trims and transcodes it with ffmpeg, and generates the tones. Raw downloads go to a gitignored `assets/.cache/`. Owner-filmed originals are not committed, only their transcoded output.
- **`assets/LICENSES.md`** has one row per file: file, title, author, source URL, licence, and changes made. CC-BY credits also go in the README later (P18).
- **Logo check:** extract a contact sheet of frames from each video and inspect it for logos, brands, readable text and faces of bystanders.
- **Recognition spot-check:** run one representative frame from each video through on-device Nano, using the P02 spike prompt approach and not committing spike changes. Fire must read as fire ("any open flame, including a candle"), the fall as a person on the floor, and the cat as a cat on a counter. Replace clips that fail. Record the results in the item Log.
- **Size check:** `du -sh assets/` is under 50 MB.

## Left to the builder

- Exact clips chosen and trim points.
- Whether `smoke.mp4` is included.
- When an owner-filmed clip is needed, the builder gives the owner a short shot list (framing, length, no logos or faces) and waits for the files.
