# P70 Live Outdoor Footage Eval Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The Pi records ≥ 8 public live cams at once, cuts clips, labels each with a stronger Gemini on the quota as it is cut, and the harness scores the app's custom-rule check over them, giving a per-rule table beside P53's.

**Architecture:** Python 3.13 stdlib-only package `tools/livecap/livecap/` with three long-running loops (record, cut, label), each a systemd user unit on the Pi under `~/hearthguard-live`. ffmpeg/yt-dlp do media; Vertex AI `generateContent` labels. `tools/livecap/livecap.sh` deploys and fetches; `fetch.py` builds `tools/harness/liveclips/`. The harness gains an additive loader for the live rule file and manifests.

**Tech Stack:** Python 3.13 stdlib (`unittest`), ffmpeg, yt-dlp standalone binary, systemd user units, TypeScript + vitest (harness).

**Spec:** `docs/superpowers/specs/2026-11-22-p70-live-outdoor-footage-eval-design.md`

## Global Constraints

- Pi cutoff **2026-11-23T08:45:00-08:00**: no record/cut/label work and no quota call after it. Backup revoke at **2026-11-23T09:15:00-08:00** if the account is still signed in. Never touch P53's `hearthguard-autogen` unit.
- Disk floor 5 GB free: recorder stops new segments below it.
- Tokens: `gcloud auth print-access-token --configuration hearthguard-quota` (Pi PATH `$HOME/google-cloud-sdk/bin`). Project `fbailogic26vrt-3058`, Vertex endpoint style of `tools/clipgen/generate.py`.
- Visual clips: 8 s, H.264, long side ≤ 640, no audio. Audio clips: 6 s mono mp3.
- Recording quality: lowest variant ≥ 360p, ≤ 480p, plus audio. Raw segments deleted ~30 min after they are cut.
- Sample: seeded 20 % per rule, ≥ 5 per rule, both sides.
- Scored set per rule ≤ 30 positives, ≤ 40 negatives. Table floor ≥ 5 pos and ≥ 10 neg; ≥ 8 rules must reach it.
- Committed only if license kind ≠ `scored-only`, stream `people` false and clip `people_visible` false; ≤ 25 MB new files in `tools/harness/liveclips/`.
- Never edit `tools/harness/clips/` or `tools/clipgen/`. No `web/src` changes. No Pi IP/user/account in the repo.
- Review page on Pi port 8791 (P53's stays on 8790).

## Review Focus

1. A stream that dies or whose HLS URL expires mid-run: the recorder re-resolves and retries with backoff, never exits the supervisor. Test in Task 2.
2. A clip whose oracle reply is malformed, truncated or blocked: it is recorded as `error` and retried at most twice, never crashes the labeller or gets a fake label. Test in Task 4.
3. Clocks crossing the cutoff mid-call or mid-loop: every loop checks the guard before each unit of work, so nothing starts after 08:45 PT. Tests in Tasks 1 and 4.
4. A segment still being written being cut: the cutter only cuts segments whose successor exists (closed files). Test in Task 3.
5. A rule present in labels but missing from `custom-rules.json`, or a scored-only clip slipping into the committed manifest: fetch refuses both. Test in Task 6.

---

### Task 1: Rules, stream list, common config, yt-dlp on the Pi

**Files:**
- Create: `tools/harness/liveclips/custom-rules.json`, `tools/livecap/streams.json`, `tools/livecap/livecap/__init__.py`, `tools/livecap/livecap/common.py`, `tools/livecap/test_common.py`, `tools/livecap/README.md`
- Modify: `.gitignore` (add `tools/harness/liveclips/local/`, `tools/harness/liveclips/manifest.local.json`)

**Interfaces:**
- Produces: `common.STOP_AT: datetime` (env `LIVECAP_STOP_AT`, default the Pi cutoff), `common.past_stop(now: datetime | None = None) -> bool`, `common.disk_low(path: Path, min_gb: float = 5) -> bool`, `common.load_streams(path: Path) -> list[dict]` (validates: unique `id`, non-empty `rules` known to `custom-rules.json`, `license.kind` in the five kinds, bool `audio`/`people`), `common.home() -> Path` (env `LIVECAP_HOME`, default `~/hearthguard-live`), `common.log(unit: str, msg: str)`.
- Stream entry: `{"id", "url", "rules": [..], "audio": bool, "people": bool, "license": {"kind", "source", "attribution", "checked"}}`.

- [ ] **Step 1:** Write `custom-rules.json` with the spec's 10 rule ids (`bird-on-nest`, `animal-at-waterhole`, `bees-at-hive`, `people-on-beach`, `boat-in-view`, `bird-at-feeder`, `bear-in-river`, `snow-or-rain`, `night-scene` visual; `birdsong` audio), detect sentences as a user would type them.
- [ ] **Step 2:** Find ≥ 12 live cams (YouTube live allowed) covering the rules, ≥ 2 per rule where possible; check each license on its page and record `checked` as "<url> 2026-11-22". Default `scored-only`.
- [ ] **Step 3:** Install the yt-dlp standalone binary to `~/hearthguard-live/bin/yt-dlp` on the Pi; for each stream run `yt-dlp -g -f '<selector>' <url>` there; drop streams that do not resolve. Selector: `best[height<=480][height>=360]/bestvideo[height<=480]+bestaudio/best[height<=480]`.
- [ ] **Step 4:** Tests `test_common.py`: `past_stop` false at 08:44:59 PT and true at 08:45:00 PT; `load_streams` rejects duplicate ids, an unknown rule, a bad license kind; accepts the committed `streams.json`.
- [ ] **Step 5:** Implement `common.py`; `python3 -m unittest discover -s tools/livecap -p 'test_*.py'` passes.
- [ ] **Step 6:** Commit.

### Task 2: Recorder (start on the Pi immediately)

**Files:** Create `tools/livecap/livecap/record.py`, `tools/livecap/test_record.py`, `tools/livecap/pi/hearthguard-live-rec.service`, `tools/livecap/livecap.sh` (commands `push`, `status` now; `fetch`, `flags` in Task 6).

**Interfaces:**
- Produces on the Pi: `~/hearthguard-live/raw/<stream>/<UTC %Y%m%dT%H%M%S>.mkv`, 300 s segments (ffmpeg `-c copy -f segment -segment_time 300 -strftime 1 -reset_timestamps 1`).
- `record.ffmpeg_cmd(stream_url: str, out_dir: Path) -> list[str]`, `record.backoff(failures: int) -> float` (10 s doubling, cap 300 s), `record.prune(raw_dir: Path, cut_marker: Callable[[Path], bool], now: float, keep_s: int = 1800) -> list[Path]` (deletes cut segments older than keep_s and any segment older than 2 h).
- Supervisor: one thread per stream; resolve with yt-dlp, run ffmpeg, on exit re-resolve after `backoff(n)`; stops all at `past_stop()` or `disk_low()`; logs to `~/hearthguard-live/rec.log`.

- [ ] **Step 1:** Tests: `ffmpeg_cmd` contains `-c copy` and the segment flags; `backoff` 10, 20, 40 … 300; `prune` deletes a cut 31-min-old file, keeps an uncut 31-min file and a cut 10-min file, deletes an uncut 121-min file.
- [ ] **Step 2:** Implement; tests pass.
- [ ] **Step 3:** `livecap.sh push` (rsync `tools/livecap/` to `~/hearthguard-live/app/`, unit files to `~/.config/systemd/user/`, daemon-reload, enable+restart the units that exist) and `status`. Env `REVIEW_HOST/USER/KEY` as `sync.sh`.
- [ ] **Step 4:** Push; check after 6 min that ≥ 8 streams have a closed segment (`livecap.sh status`). Commit.

### Task 3: Cutter

**Files:** Create `tools/livecap/livecap/cut.py`, `tools/livecap/test_cut.py`, `tools/livecap/pi/hearthguard-live-cut.service`.

**Interfaces:**
- Consumes: raw segments (Task 2), `load_streams`.
- Produces: `~/hearthguard-live/clips/<clip_id>.mp4` (+ `.mp3` when `audio`), `<clip_id>.json` sidecar `{id, stream, captured_utc, reason: "periodic"|"scene", rules, license, people, files: {visual, audio?}}`; `clip_id = "<stream>-<YYYYmmddTHHMMSS>"`; marker `<segment>.cut` once a segment is done.
- `cut.closed_segments(raw_dir: Path) -> list[Path]` (all but the newest), `cut.pick_times(seg_len: float, scene_times: list[float], seed: str, max_scene: int) -> list[tuple[float, str]]` (one periodic random offset in [0, seg_len-8]; scene times ≥ 60 s apart and ≥ 30 s from the periodic one, at most `max_scene`; all ≤ seg_len-8), `cut.scene_times(path: Path, threshold: float = 0.3) -> list[float]` (ffmpeg `select='gt(scene,T)',showinfo`), daily cap per stream 150 clips.

- [ ] **Step 1:** Tests: `closed_segments` excludes the newest; `pick_times` deterministic per seed, respects spacing, cap and bounds; empty scene list gives one periodic.
- [ ] **Step 2:** Implement (visual: `-ss t -t 8 -an -vf scale='if(gt(iw,ih),640,-2)':'if(gt(iw,ih),-2,640)' -c:v libx264 -crf 28 -preset veryfast`; audio: `-ss t -t 6 -vn -ac 1 -b:a 64k`); tests pass.
- [ ] **Step 3:** Push; within 10 min clips and sidecars appear. Commit.

### Task 4: Labeller (oracle) and sampling

**Files:** Create `tools/livecap/livecap/label.py`, `tools/livecap/livecap/oracle.py`, `tools/livecap/test_label.py`, `tools/livecap/pi/hearthguard-live-label.service`.

**Interfaces:**
- Consumes: sidecars (Task 3), `custom-rules.json` (copied into the app dir by `push`).
- Produces: sidecar gains `labels: {rule: true|false|"unsure"}`, `reasons: {rule: str}`, `people_visible: bool`, `oracle: {model, ms, tokens}`, `error?: str`, `attempts: int`; `~/hearthguard-live/review/queue.json` entries (Task 5 shape); `~/hearthguard-live/calls.jsonl`.
- `oracle.build_request(rules: list[dict], media: list[tuple[bytes, str]]) -> dict` (inline media; asks JSON `{"rules": {id: {"match": true|false|"unsure", "reason": str}}, "people_visible": bool}`, `responseMimeType: application/json`); `oracle.parse(resp: dict, rule_ids: list[str]) -> dict` (raises `OracleError` on missing rule/bad JSON/blocked); `label.sample(clips: list[dict], rule: str, seed: str = "p70", rate: float = 0.2, min_n: int = 5) -> set[str]`.
- Model: the strongest Gemini on Vertex in the quota project, confirmed by a one-call probe at build time (fallback list ordered strongest first); concurrency 4, backoff on 429/5xx, ≤ 3 attempts per clip; `past_stop()` before every call; at 09:15 PT, if `gcloud auth list` still shows the account, `gcloud auth revoke` it, then exit.

- [ ] **Step 1:** Tests: `parse` accepts a good reply; raises on truncated JSON, a missing rule, `finishReason: SAFETY`; `sample` gives ≥ 5 per rule with both sides when available, is deterministic, ~20 %; the label loop does not call the oracle when `past_stop()` is true (inject clock + fake caller); a third failure marks `error` and stops retrying.
- [ ] **Step 2:** Implement; tests pass.
- [ ] **Step 3:** Probe models on the Pi; pick oracle; push; labels appear on new clips and the backlog drains. Commit.

### Task 5: Review page on 8791

**Files:** Create `tools/livecap/review/index.html` (adapted copy of `tools/clipgen/review/index.html`), `tools/livecap/pi/hearthguard-live-review.service` (runs a copy of `tools/clipgen/review/server.py`, pushed unmodified, with root `~/hearthguard-live/review`, port 8791).

**Interfaces:** queue entries in the shape the copied server/page expect, plus `stream`, `captured_utc`, `oracle_label`, `reason`, `sampled`, `flag`; clip files served from `review/clips/` (symlinks to `~/hearthguard-live/clips`). Verdicts in `review/review.json` (Keep/Wrong/Unusable).

- [ ] **Step 1:** Adapt the page: show stream, time, oracle label per rule and reason; order flagged, then sampled, then rest.
- [ ] **Step 2:** Push; open `http://$REVIEW_HOST:8791/` and see sampled clips play. Commit.

### Task 6: Fetch into the harness set

**Files:** Create `tools/livecap/livecap/fetch.py`, `tools/livecap/test_fetch.py`; `livecap.sh fetch|flags` added; create `tools/harness/liveclips/LICENSES.md`, `manifest.json`.

**Interfaces:**
- `fetch.select(sidecars: list[dict], verdicts: dict, rules: list[str], cap_pos: int = 30, cap_neg: int = 40, seed: str = "p70") -> list[dict]` (drops error/unsure/Unusable; Wrong flips that clip's labels for the rules it covers (verdict per clip); positives all up to cap; negatives scene-first, spread over streams and hours).
- `fetch.cleared(sidecar: dict) -> bool` (kind ≠ scored-only, `people` false, `people_visible` false).
- `fetch.write(selected, out_root: Path, budget_bytes: int = 25_000_000)` writes `manifest.json` (cleared, within budget) and `manifest.local.json` (rest), `LICENSES.md` (one line per committed file: file, source, license, attribution, captured UTC), copies files to `visual/`, `audio/` or `local/{visual,audio}/`. Clip ids `live-<clip_id>`, `room` = stream's scene name, video `frames: {startSec: 1, count: 3, spacingMs: 2500}`. Labels only for the stream's rules with true/false.
- `livecap.sh fetch`: rsync sidecars + review.json + the selected files (only those) from the Pi, run `fetch.py`. `livecap.sh flags <file>`: push a flags.json and rebuild the queue.

- [ ] **Step 1:** Tests: scored-only/people/people_visible never in `manifest.json`; budget overflow goes local; caps hold; Wrong flips; unknown rule raises.
- [ ] **Step 2:** Implement; tests pass. Commit.

### Task 7: Harness loads the live set

**Files:** Modify `tools/harness/src/main.ts:121-150`; create `tools/harness/src/liveSet.ts`, `tools/harness/src/liveSet.test.ts`.

**Interfaces:**
- `mergeCustomRules(base: unknown, live: unknown | null, builtinIds: readonly string[]): {rules: CustomRule[]; errors: string[]}` (uses `parseCustomRules`; duplicate id across files is an error).
- `mergeManifests(parts: unknown[]): {clips: unknown[]; errors: string[]}` (concatenates `clips`; duplicate id across parts is an error; `null` parts skipped). `main.ts` fetches `liveclips/custom-rules.json`, `liveclips/manifest.json`, `liveclips/manifest.local.json` (404 → null) and validates the merged list.

- [ ] **Step 1:** Tests: merge works; clash errors; a missing local manifest is fine; every committed liveclips file exists and is in `liveclips/LICENSES.md`; the P53 planning-count test still passes unchanged.
- [ ] **Step 2:** Implement; `npm --prefix web run test:harness` passes. Commit.

### Task 8: Runs, review and table

- [ ] **Step 1 (Sun night):** `livecap.sh fetch`; `npm --prefix web run harness:quota` in the owner's Chrome profile, live rules only, 1 repeat; save run JSON `docs/evidence/runs/2026-11-22-p70-dryrun-quota.json`; disagreements → `flags.json` → `livecap.sh flags`; tell owner to review sample + flags.
- [ ] **Step 2 (Mon 08:45 PT):** confirm all three Pi units stopped and the account is revoked by 09:15 PT (`livecap.sh status`).
- [ ] **Step 3 (Mon ~10:00 PT):** final fetch, harness run, run JSON `2026-11-23-p70-final-quota.json`, flags, owner review, recompute table; P53-format table with committed/scored-only counts and oracle model in P70's Log.
- [ ] **Step 4:** `npm --prefix web run test:harness` and the Python tests pass; `/pick done P70`.
