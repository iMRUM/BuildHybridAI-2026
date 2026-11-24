# Generated media for the demo video (`tools/mediagen`)

Makes b-roll shots (Veo) and music beds (Lyria 2) for the demo video (P19) on the Sprint 2 quota project. Item P51; design `docs/superpowers/specs/2026-11-22-p51-generated-media-design.md`.

This is asset tooling, outside the app: it is not the app's runtime AI. Every kept file is synthetic and listed as such in `assets/generated/P51/LICENSES.md`. Generated media supports the video; it never replaces the real friend's-house story or the real cat footage. It is not used in the UI: the design brief (`docs/design/brief.md` §1) rules out photos and stock-style imagery there.

## Deadline and cost

It reuses `tools/clipgen/generate.py` (imported, not edited), including its deadline guard: every request is refused after **2026-11-22 23:59 PT** (exit 3) unless `--i-know-its-billed` is given. Existing outputs are skipped, so a rerun only pays for missing ones. Sign-in is clipgen's `hearthguard-quota` gcloud configuration (see `tools/clipgen/README.md`).

## Use

```bash
python3 tools/mediagen/generate.py --dry-run                 # print every request, send nothing
python3 tools/mediagen/generate.py music-calm-a broll-living-lamp-a   # a smoke run on this machine
python3 tools/mediagen/generate.py --force broll-door-close-a        # redo one
python3 tools/mediagen/keep.py broll-living-lamp-a music-calm-a      # copy picks into assets/generated/P51/
python3 -m unittest discover -s tools/mediagen -p 'test_*.py'        # offline tests (fake curl)
```

| kind | model (env override) | output in `.out/` |
|---|---|---|
| `video` | `veo-3.1-fast-generate-001` (`CLIPGEN_MODEL`) | `<name>.mp4`, 8 s, 16:9, 720p, no audio |
| `music` | `lyria-002` (`MEDIAGEN_MUSIC_MODEL`) | `<name>.mp3`, about 30 s instrumental, 192 kbps |

- Prompts, seeds and both negative prompts are in `prompts.json`. Keep prompts free of brands, text, faces and screens (`test_prompts.py` checks the words). `allowScreens: true` lets the phone shots keep the word "phone" (the phone lies screen down).
- `MEDIAGEN_PROMPTS`, `MEDIAGEN_OUT` and `MEDIAGEN_ASSETS` point elsewhere (tests).

## On the Pi

The batch runs on the owner's always-on LAN Pi, so raw outputs stay off the laptop. It gets a 1-hour token pushed from this machine.

```bash
export REVIEW_HOST=<pi address> REVIEW_USER=<pi user> REVIEW_KEY=~/.ssh/<key>   # never committed
bash tools/mediagen/pi.sh run          # all entries (or name some)
bash tools/mediagen/pi.sh status
bash tools/mediagen/pi.sh token        # if the batch runs past ~50 min
bash tools/mediagen/pi.sh fetch        # outputs into tools/mediagen/.out/ here
```

## Review and keep

Check every clip before keeping it, with a contact sheet (`ffmpeg -i X.mp4 -vf "fps=1,scale=320:-2,tile=4x2" -frames:v 1 X.jpg`), for faces, readable text, logos and screens. The owner picks the kept set (target: 30 MB or less in git). `keep.py` copies the picks and writes `assets/generated/P51/prompts.json` (prompt, seed, negative prompt, model, date) and `LICENSES.md`.

## P43 kinds: SVG line art, illustrations, UI sounds

P43 widened this tool from video media to all generated media. Its prompts are in `prompts-p43.json`; select them with `MEDIAGEN_PROMPTS=tools/mediagen/prompts-p43.json` (also for `pi.sh run` and `keep.py`).

| kind | model (env override) | output in `.out/` |
|---|---|---|
| `svg` | `gemini-3.8-flash`, global endpoint (`MEDIAGEN_SVG_MODEL`) | `<name>.svg`; rejected unless it parses, has the entry's `viewBox`, and has no `<script>`, `<foreignObject>`, `<text>`, `<image>`, `on*` handler or non-`#` `href` (`svg_problems`); `svgo --multipass` when installed |
| `image` | `gemini-2.5-flash-image` (`MEDIAGEN_IMAGE_MODEL`) | `<name>.webp`, ≤ 1600 px wide and ≤ 120 KB |
| `sound` | `lyria-002` (`MEDIAGEN_MUSIC_MODEL`) | `<name>.mp3`, `lengthSec` cut from `startSec`, faded, about −24 LUFS, mono |

`keep.py --item P43 <names>` copies picks to `assets/generated/P43/` (default item `P51`).

`critique.py` sends each screenshot with `docs/design/brief.md` and Impeccable's `critique.md` and `polish.md` to `gemini-3.8-flash` on the global endpoint (`MEDIAGEN_CRITIQUE_MODEL`) and writes JSON findings. It is a second critic only: verify every finding before acting. On the Pi: `pi.sh critique docs/design/p43/before`, then `pi.sh critique-fetch` (writes `docs/design/p43/critique-<n>.json`). Gemini text models answer on the quota project only through the global endpoint (`gemini-2.5-pro` and the pro previews return 404 there, as of 2026-11-22).
