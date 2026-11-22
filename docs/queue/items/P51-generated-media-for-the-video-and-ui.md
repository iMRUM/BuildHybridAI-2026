# P51 — Generated media for the video and UI

Status lives in the index (`../README.md`), not here.

## Why

Veo and Imagen are free on the quota only until Monday. Generated illustrations and short shots can lift the redesign (P40-P41) and the demo video (P19) without unlicensed media.

## Sources

- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §10.4
- `docs/queue/items/P19-demo-video.md`, `docs/queue/items/P40-visual-system-v2-and-first-screen.md`
- `tools/clipgen/README.md`
- README "Settled": the video opens with the friend's house (a real story)

## Decided

- Owner, 2026-11-21: approved.
- Quota project `fbailogic26vrt-3058` is free only until Mon 2026-11-23 23:59 PT; nothing may run on it after that (billed). The judged app stays on `hearthguard-2026`.
- Generated media never replaces the real opening story or the real cat footage; it is labelled synthetic in licenses.
- Tooling lives in `tools/mediagen` (reusing `tools/clipgen` code by import or copy), so it runs in parallel with P45.
- Not app runtime AI, so §6's "no ML outside Firebase AI Logic" does not apply (as in §10.4).

## Open question

What to make: UI empty-state and onboarding illustrations, B-roll for P19, a draft voiceover? Should video B-roll be made at all, given the "real story" opening?

## Done when

- Chosen assets are in `assets/generated` with prompts and `LICENSES.md` entries, and the P19 and P40 item Logs point to them.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-21: added by `/superbrainstorming` (quota push: more eval cases, best results at the lowest price, before the quota ends Mon 2026-11-23 23:59 PT).
- 2026-11-22: done (session `4f3f70fd-febd-4a0d-ac3c-9bdf3200e5e1`). Spec `docs/superpowers/specs/2026-11-22-p51-generated-media-design.md`, plan `docs/superpowers/plans/2026-11-22-p51-generated-media.md`.
  - **Decided** (owner: "go ahead with your recommendations"): video media only. No UI images (brief §1 rules out photos and stock imagery) and no voiceover (P19 has no script yet).
  - **Changed:** `tools/mediagen/` has `generate.py` (imports `tools/clipgen/generate.py` unchanged for the Vertex client, the deadline guard and Veo; adds a `music` kind for Lyria 2 `lyria-002:predict`, accepting `audioContent` or `bytesBase64Encoded`), `keep.py` (copies picks into `assets/generated/` and writes `prompts.json` and `LICENSES.md`), `pi.sh` (run/token/status/fetch on the LAN Pi), `prompts.json` (12 b-roll, 6 music), a README and 4 test files.
  - **Generated** on the quota project on 2026-11-22: 12 b-roll clips (Veo 3.1 fast, 8 s, 720p, silent) and 6 music beds (Lyria 2, about 33 s, MP3 192 kbps). The two phone shots were regenerated once with new seeds (the first versions flipped the phone). Contact sheets were checked for faces, text, logos and screens. The owner kept **everything** (18 files, 34 MB, over the 30 MB target by the owner's choice) in `assets/generated/`. Ran on the laptop, not the Pi: the Pi's address was not available to the session, and the batch was only about 35 MB.
  - **Verified:** `python3 -m unittest discover -s tools/mediagen -p 'test_*.py'` → 18 tests OK; `bash tools/clipgen/generate.test.sh` still passes.
  - **Review:** fresh whole-branch review. One Important finding fixed: `pi.sh run` with no names passed `''` (test `test_run_without_names_passes_no_empty_argument`). Repo-wide: commits carry the owner's personal email (already tracked: fix before going public). Deferred minors: raw output lost if ffmpeg fails, and a partial output from a killed run counts as done; `keep.py` accepts a 0-byte file, records the keep date rather than the generation date, and can leave copied files without metadata if a copy fails partway; `pi.sh status` never prints "not running"; a `REVIEW_KEY` with spaces breaks rsync; the music is about 33 s, not 30.
