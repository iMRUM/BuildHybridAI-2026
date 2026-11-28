# Demo media licences

Every file under `assets/demo/` and `assets/sounds/` is listed here with its source and licence.
Only CC0, CC-BY, owner-contributed (released under this repo's Apache-2.0) and generated media are used.
`demo/fall.mp4`, `demo/fire-attended.mp4` and `demo/cat-counter.mp4` are **synthetic test footage** made with an AI video model (P33); they show no real people.
No file shows third-party logos or trademarks. Rebuild everything with `bash assets/build.sh`;
verify with `bash assets/check.sh`.

| File | Title | Author | Source | Licence | Changes |
|---|---|---|---|---|---|
| `sounds/siren.mp3` | Siren sweep | Hearthguard (ffmpeg) | `assets/build.sh` | generated | 600–1200 Hz sine sweep, 4 s |
| `sounds/chime.mp3` | Two-note chime | Hearthguard (ffmpeg) | `assets/build.sh` | generated | 880 + 1320 Hz decaying sines, 1.5 s |
| `demo/smoke-alarm.mp3` | Smoke-alarm T3 beep | Hearthguard (ffmpeg) | `assets/build.sh` | generated | 3100 Hz T3 pattern, 9 s |
| `demo/baby-crying.mp3` | Crying newborn baby | the_yura | https://commons.wikimedia.org/wiki/File:Crying_newborn_baby.ogg | CC0 1.0 | trimmed 8.5–19.5 s, mono, 44.1 kHz |
| `sounds/bark.mp3` | LBS_FX DOG Small Alert Bark001 | LittleBigSounds | https://freesound.org/people/LittleBigSounds/sounds/163459/ | CC0 1.0 | from HQ preview, mono, 44.1 kHz |
| `demo/fire-unattended.mp4` | Christmas Tree Fire: Watered Tree vs. Dry Tree | National Institute of Standards and Technology (NIST) | https://commons.wikimedia.org/wiki/File:Christmas_Tree_Fire_Watered_Tree_vs._Dry_Tree.webm | Public domain (US government work) | right half cropped to remove caption, logo and timer; 0:10–0:28; no audio |
| `demo/fall.mp4` | Adult trips and stays down in a hallway (synthetic test footage) | Hearthguard (generated) | P33 `tools/clipgen` (Vertex AI Veo, prompt `fall`) | synthetic test footage, generated with veo-3.1-fast-generate-001 on 2026-11-21; Apache-2.0 with this repo | 8 s generated, lengthened to 12-15 s (last-frame hold or crossfaded repeat), 720p, no audio |
| `demo/cat-counter-hold.mp4` | Cat jumps onto a kitchen counter and sits, long hold (synthetic test footage) | Hearthguard (generated) | `demo/cat-counter.mp4` via `assets/build.sh` | synthetic test footage, generated with veo-3.1-fast-generate-001 on 2026-11-27; Apache-2.0 with this repo | `demo/cat-counter.mp4` with its last frame held 30 s more (43 s), for the P14 demo household (a loop restart would otherwise take every cloud check) |
| `demo/fall-hold.mp4` | Adult trips and stays down in a hallway, long hold (synthetic test footage) | Hearthguard (generated) | `demo/fall.mp4` via `assets/build.sh` | synthetic test footage, generated with veo-3.1-fast-generate-001 on 2026-11-21; Apache-2.0 with this repo | `demo/fall.mp4` with its last frame held 45 s more (57 s), for the P14 demo household (person-fallen needs 30 s still) |
| `demo/fire-attended.mp4` | Person beside a burning fireplace (synthetic test footage) | Hearthguard (generated) | P33 `tools/clipgen` (Vertex AI Veo, prompt `fire-attended-b`) | synthetic test footage, generated with veo-3.1-fast-generate-001 on 2026-11-21; Apache-2.0 with this repo | 8 s generated, lengthened to 12-15 s (last-frame hold or crossfaded repeat), 720p, no audio |
| `demo/cat-counter.mp4` | Cat jumps onto a kitchen counter and sits (synthetic test footage) | Hearthguard (generated) | Sprint 3 `tools/clipgen` (Vertex AI Veo, prompt `cat-counter`) | synthetic test footage, generated with veo-3.1-fast-generate-001 on 2026-11-27; Apache-2.0 with this repo | 8 s generated, last frame held 5 s (13 s), 720p, no audio |
| `sounds/clap.mp3` | Hand Clap | adammusic18 | https://freesound.org/people/adammusic18/sounds/208875/ | CC0 1.0 | from HQ preview, mono, 44.1 kHz |
