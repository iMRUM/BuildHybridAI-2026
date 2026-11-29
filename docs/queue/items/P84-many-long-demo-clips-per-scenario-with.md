# P84 — Many long demo clips per scenario, with a shuffle button

Status lives in the index (`../README.md`), not here.

## Why

Judges should be able to try many different scenes per demo camera, not one bundled clip each. More varied, realistic footage shows the rules work beyond one staged clip.

## Sources

- `web/src/demo/catalog.ts` (demo cameras and their clips)
- `tools/clipgen/` (Veo generator) and `tools/clipgen/pi/autogen.sh` (Pi background runner)
- `tools/drive-upload/` (Pi rclone uploader, every 2 h)
- `docs/firebase.md` "Quota project (Sprint 3, Vertex AI only)"
- `assets/generated/README.md` (where generated media goes)

## Decided

- Owner request, 2026-11-29: as many clips as possible, each as long as possible, authentic and realistic.
- Generated on the Pi (never the laptop) with Veo on the Sprint 3 lab quota (gcloud config `hearthguard-quota`, already signed in on the Pi). Free until 2026-11-30 14:00 PT. No credentials in the repo.
- Each clip is extended to the longest length Veo allows (chained extend calls).
- Scenarios: the current ones (fire, cat on the counter, fall, baby crying) plus new scientific, educational and environmental scenes.
- Clips land in `assets/generated/P84/` with `LICENSES.md` entries (Synthetic (generated), model, date, prompt).
- Each demo camera gets a shuffle button that picks another clip for its scenario.
- A second Pi script uploads each video to the owner's Drive as it arrives (event-driven, next to the existing 2-hour timer).

## Open question

How long can a chained Veo clip get before it stops looking real? How many clips fit in the hosting bundle and the quota time left? Do new scenes map to existing built-in rules, or to seeded custom rules?

## Done when

- The Pi generator runs in the background and makes clips for every scenario.
- Each new clip appears in the owner's Drive within minutes of finishing.
- The hosted demo has a shuffle button on each camera, cycling at least 3 clips per scenario.
  - Amended 2026-11-29 (owner): the lab project ended about 20 h early, so baby (2), creek (1 plus the bundled P53 clips) and fall (1) close below 3; the other scenarios have 3 or more.
- `LICENSES.md` is updated for every clip.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-29: added via /add, owner approved.
- 2026-11-29: Spike 2026-11-29 on the Pi: veo-3.1-fast-generate-001 extend works with inline bytesBase64Encoded on the lab account; output is input+7 s combined (8.0 -> 15.05 s), audio kept, ~60 s per call; raw ~7.5 MB per 8 s. Lab account granted roles/storage.objectAdmin on the hearthguard-2026 bucket (owner approved), Pi write+delete verified. Plan: docs/superpowers/plans/2026-11-29-p84-many-long-demo-clips.md
- 2026-11-29: Amended 2026-11-29: (1) default clip length 15 s, not 64 s - on the Pi every Veo extend sharpens the picture further (also with a softened window and with image-to-video chaining) and clips look artificial by 22-29 s; P84_TARGET_SEC raises it. (2) Gate bar realism >= 3 (owner): calibrated on the demo's clips - real NIST fire 5, approved Veo cat 3, approved Veo fall 2. (3) Prompt style changed to P33's plain home-camera wording. Runner hearthguard-p84-autogen started on the Pi 09:06Z; Drive path watcher verified with a probe file.
- 2026-11-29: Model switched 2026-11-29 10:36Z (owner approved): the Pi runner now uses standard `veo-3.1-generate-001` instead of the clipgen default `veo-3.1-fast-generate-001` (the Fast default came from P33 with no recorded reason; the quota is free, and most Fast clips failed the realism gate). Set by `CLIPGEN_MODEL` in the unit (repo copy updated; on the Pi as drop-in `hearthguard-p84-autogen.service.d/model.conf`). First ~20 standard clips: 2 kept (about 10%) against 3 of 67 on Fast (about 4.5%), mean realism unchanged at about 2. Too few to call it, and morphing in falls and cat jumps remains the main reject reason on both models.
- 2026-11-29: Resumed 13:50Z (session cec72272-009a-4e18-85e3-913870f3f742). Hosting, Storage rules and CORS already live (P87 shipped the app code; live bundle has "Shuffle clip", manifest CORS ok from the hosted origin). Published so far: fire 2, baby/lab/classroom/hillside/cat 1 each, fall/creek 0. The runner was starving itself: fewest-first spent ~140 attempts on fall (0 kept) and 44 on filtered baby prompts while fire (2 of 8) and hillside (1 of 1) sat idle. Fix `fca00eb`: a scenario with >= 20 attempts and < 5% kept waits until the others reach 3. Owner decision: fall and cat pass at realism 2 with the event shown, after the owner keeps them on a review page (`eae520d`, Pi port 8792); 6 newest near-misses of each seeded there. `python3 -m unittest tools/clipgen/test_p84.py`: 48 OK. Both deployed to the Pi and running.
- 2026-11-29: Resumed 18:33Z (session af37ec54-c5a2-4c7e-944a-e6bb8bfce5b8). Lab project fb-ailogic26vrt-3323 went DELETE_REQUESTED about 17:28Z (every Veo and gate call 403 since), about 20 h before its stated end: generation is over. Live manifest (17:21Z): cat 7, fire 4, lab 3, classroom 3, hillside 3, baby 2, creek 1, fall 0; 6 fall near-misses wait on the review page. Owner approved: Pi runner stopped and disabled; devstar3323 objectAdmin on gs://hearthguard-2026.firebasestorage.app removed (verified gone from the bucket policy). Next: owner reviews fall, then P84 closes with Done when amended to what got made.
- 2026-11-29: Done. Owner reviewed the fall near-misses: kept 1 (`fall/rug-trip-133.mp4`, 15 s), marked 8 unusable. Published it with the owner's login from the laptop (`P84_GCLOUD_CONFIG=default python3 tools/clipgen/p84_publish.py add ...`), since the lab account's bucket access is revoked; manifest updated 18:47Z, clip serves HTTP 200, and it is in Drive under `raw/hearthguard-p84/final/fall/`. Final live set, 24 clips: cat 7, fire 4, lab 3, classroom 3, hillside 3, baby 2, creek 1, fall 1. `assets/generated/P84/LICENSES.md` generated from the live manifest by `tools/clipgen/p84_licenses.py` (24 rows). `python3 -m unittest tools/clipgen/test_p84.py`: OK. Spec `docs/superpowers/specs/2026-11-29-p84-many-long-demo-clips-design.md`, plan `docs/superpowers/plans/2026-11-29-p84-many-long-demo-clips.md`. The Pi runner is disabled; the review page (`hearthguard-p84-review`, port 8792) still runs with an empty queue. Nothing to deploy: the demo reads the manifest at runtime. Publish freeze 2026-11-30 14:00 PT still guards `p84_publish.py`.
- 2026-11-29: Hosted check (Playwright on hearthguard-2026.web.app): manifest loads from the hosted origin (CORS ok, counts as above), fall/rug-trip-133.mp4 plays in a video element (15.04 s), live bundle has 'Shuffle clip'. Lab login revoked on laptop and Pi (gcloud auth list shows no gcplab account).
