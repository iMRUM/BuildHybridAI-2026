# P84 generated demo clips

Long (about 64 s) synthetic clips for the "Try the demo" cameras, one scenario per camera: unattended fire, cat on
the counter, person fallen, baby crying, plus a science lab, a classroom, a hillside and a creek. Each demo camera
has a "Shuffle clip" button that cycles through them.

**Where the media lives (owner, 2026-11-29):** not in git. Passing clips are published to the judged project's
Storage under `demo-clips/` (public read) and listed in `demo-clips/manifest.json`, which the hosted demo reads. Every
clip, passed or rejected, is also in the owner's Google Drive under
`Hearthguard generated assets/raw/hearthguard-p84/`. This folder keeps only `LICENSES.md` (generated from the
manifest by `tools/clipgen/p84_licenses.py`) and this README.

How they are made: `tools/clipgen/README.md`, section "P84: long demo clips".
