# P84 Many Long Demo Clips Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Pi-generated long Veo clips for 8 scenarios. Each clip goes to the owner's Drive as it lands, passes a Gemini gate, and is published to `hearthguard-2026` Storage with a manifest. The hosted demo gets 4 new cameras with seeded rules and a shuffle button per camera.

**Architecture:**
- Python and bash tools in `tools/clipgen/`, run by a systemd user unit on the Pi. They reuse `generate.py`'s Vertex client and its guards.
- A systemd path watcher in `tools/drive-upload/` uploads to Drive.
- The web side adds a manifest-backed clip picker in `web/src/demo/`. A demo `FileSource` resolves its URL at each start, so shuffle is just "set choice, then `hub.retry(id)`".

**Tech Stack:** Python 3 (unittest), bash, ffmpeg, gcloud storage, rclone, systemd. TypeScript, React, Vitest.

**Spec:** `docs/superpowers/specs/2026-11-29-p84-many-long-demo-clips-design.md`

Session lines: already in the P84 worktree (no new worktree); run `/pick done P84` before finishing; ask choices and approvals with `AskUserQuestion`.

## Global Constraints

- Quota project `fb-ailogic26vrt-3323`, gcloud `--configuration hearthguard-quota`, gcloud at `~/google-cloud-sdk/bin` on the Pi. Free until 2026-11-30 14:00 PT.
- Runner stop time `2026-11-30T13:30:00-08:00`. Publish freeze `2026-11-30T14:00:00-08:00` (publish and remove refuse after it).
- Bucket `gs://hearthguard-2026.firebasestorage.app`, prefix `demo-clips/`, manifest `demo-clips/manifest.json`, `Cache-Control: no-cache` on the manifest.
- Veo model `veo-3.1-fast-generate-001`, 720p, 16:9, base 8 s. Extend: input is the last 8 s, and each call adds 7 s. Default target 64 s.
- Gate model `gemini-3.1-pro-preview` on the global endpoint. Pass means realism ≥ 4 and the event is yes.
- Pi output root `~/hearthguard-p84/` with `work/`, `final/<scenario>/`, `rejected/<scenario>/` and `published.json`.
- Drive: remote `hearthguard-drive`, folder `Hearthguard generated assets/raw/hearthguard-p84`.
- No credential, account address or Pi address in the repo.
- Camera ids `demo-lab`, `demo-classroom`, `demo-hillside`, `demo-creek`. The rule ids are the same as the camera ids.
- English UI copy: the button is "Shuffle clip"; the empty state is "Clips are still being generated".

## Review Focus

1. Manifest fetch fails or returns bad JSON: the four original cameras still play their bundled clip, and the new four show the empty state. Tested in Task 7.
2. A scenario with exactly 1 clip: shuffle keeps it and doesn't spin. Tested in Task 7.
3. An old guest household (seed marker present, no new sources): the new cameras and rules get added once. Tested in Task 8.
4. Extend returns the combined video (input plus 7 s) rather than only the new part: append only the last 7 s. Tested in Task 2.
5. The publisher runs after the freeze or the runner after its stop time: it refuses, and the Pi revokes its login. Tested in Tasks 4 and 5.

---

### Task 1: Spike (extend on the lab account)

Run `p84_spike.py` (scratchpad) on the Pi: base plus 2 extends. Record in the item Log:
- whether extend works with inline bytes
- the output duration versus the input (combined or new-only)
- audio present or not
- seconds per call
- MB per 8 s

If inline bytes are refused, switch to `gcsUri` using a lab bucket `gs://fb-ailogic26vrt-3323-p84`. If extend is refused entirely, switch to the image-to-video fallback (Task 2's `mode="i2v"`).

### Task 2: Prompts and the long-clip builder

**Files:** Create `tools/clipgen/p84_prompts.py`, `tools/clipgen/p84_long.py`, `tools/clipgen/test_p84.py`.

**Interfaces:**
- Produces `p84_prompts.SCENARIOS: dict[str, dict]`. Each entry has `camera`, `room`, `rule` (the detect text the gate uses), `audio: bool`, and `variants: list[{"id": str, "segments": list[str]}]`.
- Produces `p84_long.build(scenario: str, variant: dict, target_sec: int, out_root: Path, vx) -> Path | None`. It writes `final/<scenario>/<variant id>-<seed>.mp4` (and `.m4a` for audio scenarios) atomically and returns the path, or `None` on failure.
- Produces `p84_long.append_tail(cur: Path, ext: Path, input_sec: float, dest: Path) -> None`.

- [ ] Tests (unittest, fake `vx` whose `call` returns canned operations and a fake ffmpeg/ffprobe through `P84_FFMPEG`/`P84_FFPROBE`, or real ffmpeg on tiny generated `testsrc` clips):
  - `test_every_scenario_has_3_variants`
  - `test_event_starts_by_segment_3`: a variant's segment index of the first segment containing the scenario's event keyword is ≤ 2
  - `test_no_text_terms`: no "text", "caption", "logo" or "child" in any prompt
  - `test_fire_has_nobody`: every fire variant says "Nobody is in the room" in every segment
  - `test_append_only_new_tail`: when extend output = input + 7 s, the result length is cur + 7 ± 0.2
  - `test_atomic`: on failure nothing is in `final/`
  - `test_target_rounds_extends`: a 64 s target gives 8 extend calls
- [ ] Implement:
  - 8 scenarios × ≥ 3 variants. Segments are written as a static security-camera script; the `baby` scenario uses `generateAudio`.
  - `build`: base text-to-video, then a loop: cut the last 8 s (re-encode at 24 fps), extend with the next segment (cycling the last segments), and `append_tail`.
  - Encode: `libx264 -crf 28 -preset veryfast -movflags +faststart`. Audio is aac when `audio`, otherwise `-an`.
  - Retry a failed call once.
- [ ] Run `python3 -m unittest tools/clipgen/test_p84.py`, expecting PASS, then commit.

### Task 3: Gate

**Files:** Create `tools/clipgen/p84_gate.py`; add its tests to `test_p84.py`.

**Interfaces:** `gate(path: Path, scenario: dict, vx) -> {"pass": bool, "realism": int, "event": bool, "why": str}`. `vx` is a `GlobalVertex` as in `tools/mediagen/critique.py`. The video is sent inline (the clip is ≤ 15 MB, `video/mp4`), with `responseMimeType` set to JSON.

- [ ] Tests:
  - `test_gate_parses_pass` (realism 4, event true → pass)
  - `test_gate_low_realism_fails`
  - `test_gate_bad_json_fails_closed`
  - `test_gate_prompt_includes_rule_text_and_preconditions` (fire → "nobody")
- [ ] Implement, run the tests, commit.

### Task 4: Publisher (Pi → Storage, manifest, freeze)

**Files:** Create `tools/clipgen/p84_publish.py` (Python, for the JSON merge) and its tests in `test_p84.py`.

**Interfaces:**
- `publish(clip: Path, scenario: str, title: str, sec: int, now) -> None`
- `remove(name: str, now) -> None`
- CLI: `p84_publish.py add <clip> <scenario> <title> <sec>` and `p84_publish.py remove <scenario>/<file>`
- gcloud is reached through `P84_GCLOUD` (default `gcloud`) with `--configuration hearthguard-quota`. The current manifest is read with `gcloud storage cat` (missing → empty). Each clip is uploaded with `gcloud storage cp`, then the manifest with `--cache-control=no-cache --content-type=application/json`.

- [ ] Tests:
  - `test_publish_merges_manifest` (2 publishes → 2 entries, `version` 1, `updated` set)
  - `test_publish_idempotent` (same file twice → one entry)
  - `test_remove_drops_entry`
  - `test_refuses_after_freeze` (now = 2026-11-30T22:00:01Z → SystemExit 3, no gcloud call)
  - `test_only_demo_clips_prefix`
- [ ] Implement, run the tests, commit.

### Task 5: Pi runner, unit, Drive watcher

**Files:**
- Create `tools/clipgen/pi/p84-autogen.py` (round-robin loop calling `build`, then `gate`, then `publish`, or a move to `rejected/`) and `tools/clipgen/pi/hearthguard-p84-autogen.service`.
- Create `tools/drive-upload/p84-watch.sh` (rclone copy of `~/hearthguard-p84/final` and `rejected` to the Drive folder, `--min-age 5s --exclude ".*"`).
- Modify `tools/drive-upload/install.sh` (subcommand `p84` writes `hearthguard-p84-watch.path` with `PathChanged=%h/hearthguard-p84/final` and `PathChanged=%h/hearthguard-p84/rejected`, plus `MakeDirectory=yes`, and a oneshot service).
- Modify `tools/drive-upload/upload.sh` (with `DRIVE_RAW=1`, also copy `~/hearthguard-p84/{final,rejected}`).
- Tests: `tools/clipgen/test_p84.py` (runner) and `tools/drive-upload/test.sh` (new cases).

**Interfaces:** the runner takes `P84_WORKERS` (default 3), `P84_TARGET_SEC` (64), `P84_STOP_AT` and `P84_ROOT`. Its order is round-robin over the scenario with the fewest `final`+`published` clips, then the next unused variant and seed. At the stop time it runs `gcloud auth revoke <account>` and `systemctl --user disable hearthguard-p84-autogen`.

- [ ] Tests:
  - `test_round_robin_fewest_first`
  - `test_past_stop_revokes_and_disables`
  - `test_rejected_goes_to_rejected_dir`
  - drive test: `p84-watch.sh` copies both dirs to `raw/hearthguard-p84/{final,rejected}`, and `upload.sh DRIVE_RAW=1` includes them
- [ ] Implement, run both tests, commit.
- [ ] Deploy to the Pi:
  - rsync `tools/clipgen` to `~/hearthguard-p84/tools/clipgen`
  - install the units
  - `systemctl --user enable --now hearthguard-p84-autogen hearthguard-p84-watch.path`
  - verify the first clip lands in `final/`, then Drive (`rclone ls`), then the manifest

### Task 6: Storage rules, CORS, LICENSES

**Files:**
- Modify `storage.rules` (add a `demo-clips/{path=**}` public read rule, no write).
- Create `tools/clipgen/p84-cors.json` (GET and HEAD from `https://hearthguard-2026.web.app`, `https://hearthguard-2026.firebaseapp.com`, `http://localhost:5173`, `http://127.0.0.1:5173`; response header `Content-Type`, `Range`).
- Create `assets/generated/P84/README.md` and `LICENSES.md`.
- Create `tools/clipgen/p84_licenses.py` (manifest plus prompts → LICENSES.md rows: file, "Synthetic (generated)", model, date, variant id).
- Test: add a rules test case if `firestore`/`storage` rule tests exist (`grep -rl storage.rules web functions`); otherwise a unittest for `p84_licenses.py`.

- [ ] Implement, test, commit. CORS apply and rules deploy are in Task 10 (owner approval).

### Task 7: Clip picker (manifest) and lazy demo URL

**Files:**
- Create `web/src/demo/clips.ts` and `clips.test.ts`.
- Modify `web/src/demo/catalog.ts` (+test): add `scenario` to `DemoSource`, the 4 new sources (`kind: "file"`, `modalities: ["video"]`, `clip: null`), and `DEMO_CLIPS` lists only the non-null bundled clips.
- Modify `web/src/sources/file.ts`: `FileSource` takes `url: string | (() => string | undefined)`, and `open()` resolves it. `createFileSource` passes `() => demoClipUrl(doc.id)` for demo ids. A demo source with no URL yet throws `"Clips are still being generated"`.

**Interfaces:**
- `loadManifest(fetchFn = fetch): Promise<void>` (once per page, errors swallowed)
- `clipsFor(scenario): DemoClip[]` with `DemoClip = { url: string; title: string; sec: number }`. Bundled clip 0 comes first for the old four.
- `currentClip(sourceId): DemoClip | undefined`
- `shuffle(sourceId): DemoClip | undefined`: random, not the current one, kept in sessionStorage key `hg.demoClip.<sourceId>`
- `demoClipUrl(sourceId)` now returns `currentClip(sourceId)?.url`
- The manifest URL is `https://firebasestorage.googleapis.com/v0/b/${storageBucket}/o/${encodeURIComponent("demo-clips/manifest.json")}?alt=media`, and each clip URL is built the same way.

- [ ] Tests:
  - `falls back to bundled when the manifest fails`
  - `new cameras have no clip until the manifest lists one`
  - `shuffle never repeats the current clip when there are 2+`
  - `shuffle with one clip keeps it`
  - `choice survives a reload (sessionStorage)`
  - `bad manifest JSON is ignored`
  - existing catalog tests updated: "lists the four bundled clips" and "8 cameras each in its own room"
- [ ] Implement, run `cd web && npx vitest run src/demo src/sources`, commit.

### Task 8: Seed the new cameras and rules

**Files:** Modify `web/src/demo/seed.ts` and its test (create `seed.test.ts` if none: `grep -l seedDemo web/src -r`).

The rules use `name`/`detect` from the spec table. Actions:
- lab: `[{type:"sound",sound:"siren",on:"detecting"},{type:"push"}]`
- the others: `[{type:"push"}]`

All rules: `severity: "warning"` (lab `"critical"`, if the model has these values; check `Severity` in `web/src/rules/model.ts`), `modality: "visual"`, `cooldownSec: DEMO_COOLDOWN_SEC`, `confirmInCloud: false`, `enabled: true`.

New rooms get presence "empty for 10 min", like the fire room.

The upgrade path: when the marker exists, add any missing new source or rule without rewriting the existing ones.

- [ ] Tests:
  - `seeds 8 cameras and 5 custom rules`
  - `upgrades an old seed with only the new cameras and rules`
  - `second run writes nothing`
- [ ] Implement, test, commit.

### Task 9: Shuffle button and hub slot

**Files:**
- Create `web/src/demo/DemoShuffle.tsx` and its test.
- Modify `web/src/ui/hub/SourceTile.tsx` (optional prop `extra?: ReactNode`, rendered in the tile header next to the menu).
- Modify `web/src/ui/hub/HubScreen.tsx` (for guest households and demo ids: `extra={<DemoShuffle sourceId=… onShuffled={() => hub.retry(id)} />}`; call `loadManifest()` on mount for guests).

`DemoShuffle` behaviour:
- An icon button with `aria-label` "Shuffle clip" and title "Shuffle clip".
- On click, `shuffle(id)` then `onShuffled()`.
- Shows "<title> · n of N" for 3 s in a `role="status"` span.
- Disabled when there are fewer than 2 clips.

- [ ] Tests:
  - `shows only for demo cameras`
  - `click picks a new clip and restarts the camera`
  - `disabled with one clip`
- [ ] Implement, run `npx vitest run src/demo src/ui/hub` and `npx tsc -b`, commit.

### Task 10: Deploy and verify (owner-approved step)

- [ ] Ask the owner's approval, then run:
  - `gcloud storage buckets update gs://hearthguard-2026.firebasestorage.app --cors-file=tools/clipgen/p84-cors.json`
  - `firebase deploy --only storage,hosting --project hearthguard-2026`
- [ ] Hosted check in Chrome:
  - a fresh guest demo shows 8 cameras
  - shuffle changes the clip on each
  - each new rule fires at least once (hub timeline)
- [ ] Record the results in the item Log. Update `tools/clipgen/README.md` with a P84 section: setup, run, stop, cleanup (remove the IAM binding after the freeze, revoke the Pi login).
