# P70: Live outdoor footage eval (design)

Queue item: `docs/queue/items/P70-live-outdoor-footage-eval-recorded-on-th.md`. Project spec §5.2 (custom rules), §10.4 (quota work), §10.5 (accuracy report). Builds on P53 (`docs/superpowers/specs/2026-11-21-p53-custom-rule-eval-beyond-home-design.md`): custom-rule scoring in the harness, the Pi's `hearthguard-quota` gcloud login, the sample-plus-disagreements label check.

## Session instructions (carry into the plan)

- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- When reaching `superpowers:finishing-a-development-branch`, run `/pick done P70` first.
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute docs/superpowers/specs/2026-11-22-p70-live-outdoor-footage-eval-design.md` in place of `superpowers:writing-plans`.

## Intent and why

P53 showed that a Hearthguard custom rule (one plain-English sentence) generalises beyond the home, but only on generated scenes. Real footage from public live cameras (nests, hives, waterholes, beaches, rivers, feeders) makes that claim much stronger for the README and Devpost. The Sprint 2 quota (`fbailogic26vrt-3058`) is free only until **Mon 2026-11-23 23:59 PT** (about 36 hours after this design), so the owner wants the Pi to record many streams at once and label each clip on the quota as soon as it is cut. Recording, cutting and labelling run at the same time as a pipeline, and the work should use as much of the quota as it usefully can.

## Goals

- The Pi records **at least 8 public live streams at the same time**. The clips cover **at least 8 custom rules** beyond the home, and each of those rules reaches the floor below.
- Every clip is cut and then labelled on the quota by a stronger Gemini model (the "oracle") within minutes of capture, all before the Pi cutoff (Mon 08:45 PT, ahead of P53's 09:00 PT revoke). A guard stops all Pi quota use there.
- Labels are checked by a **random sample plus disagreements** (owner, 2026-11-22), as in P53.
- Each scored clip has a recorded license status. Only cleared clips are committed.
- One quota cloud run of the app's own check (`npm --prefix web run harness:quota`) over the live clips, logged in P70's Log with a per-rule precision/recall table in the same format as P53's.
- `npm --prefix web run test:harness` passes.

## Non-goals

- No app changes (`web/src`): no prompt, model or threshold changes. The eval measures the app as a user would run it.
- No edits to `tools/harness/clips/` (P45's files) or to `tools/clipgen/` (P45/P53's tooling). P70's code lives in `tools/livecap/`, and its clips and manifests live in `tools/harness/liveclips/`.
- Writing the README or Devpost accuracy section itself. P70 delivers the table in its Log.
- An on-device (Nano) run. It is optional and can run after the deadline if time allows.

## Anti-goals

- Committing anything without a verified free license, or anything that shows identifiable people, even when the source is public domain. Such clips are scored only and never committed.
- Any quota call after the cutoff.
- A Pi credential that outlives the cutoff, or any credential, IP address, user name or account address in the repo.
- A table padded with trivial negatives. Negatives are sampled from the same cams as the positives, at different times.
- Stopping or disrupting P53's Pi loop (owner: share it, do not stop it).

## Constraints

- Pi: Raspberry Pi 5, 4 cores, 16 GB RAM, about 47 GB free on 2026-11-22. P53's `hearthguard-autogen` loop runs beside it (load about 3.5, mostly waiting on the network). ffmpeg and ffprobe are installed. yt-dlp is not: install its standalone binary into a P70 folder on the Pi (`~/hearthguard-live/bin`), not system-wide.
- Pi access: SSH with env vars `REVIEW_HOST`, `REVIEW_USER`, `REVIEW_KEY` (the same variables as `tools/clipgen/review/sync.sh`), never in the repo. Laptop disk is nearly full: raw recordings stay on the Pi, and only the scored clip files come to the laptop.
- Tokens: the Pi mints 1-hour access tokens from its own gcloud login (`gcloud auth print-access-token --configuration hearthguard-quota`), the same as P53. Calls go to Vertex AI in the quota project, in the style of `tools/clipgen/generate.py` (`{REGION}-aiplatform.googleapis.com/.../publishers/google/models/<model>:generateContent`).
- **Pi cutoff:** P53's loop revokes the quota login on the Pi at **Mon 2026-11-23 09:00 PT** and stays untouched (owner), so all Pi labelling ends by then. See **Shared cutoff** below.
- **YouTube** (owner, 2026-11-22): YouTube live cams may be recorded with yt-dlp (owner accepts the terms-of-service risk). YouTube clips are scored only unless the stream's own owner publishes it under a free license (e.g. an agency channel).
- Clip formats as P53/P45: visual clips are H.264, long side ≤ 640, ≤ 8 s, no audio. Audio clips are mono mp3, about 6 s.
- Standing constraint: no unlicensed third-party media in the public repo.

## Approaches considered

1. **A Pi pipeline of three continuous parts: record, cut, label (chosen by the owner, 2026-11-22).** Each cam is recorded with stream copy (no re-encode) into rolling chunks. A cutter makes clips on a schedule and on scene changes. A labeller sends each new clip to the oracle at once. This is the only approach that meets "label right after capture" and covers motion and audio rules.
2. Record now, label in one batch near the end. Simpler, but labelling comes late, and rate-limit or prompt problems would surface too close to the deadline. Dropped.
3. Public-domain still cams only. Everything could be committed, but there is no motion or audio, few of the rules fit, and many such cams update only every few minutes. Dropped.

Label truth (owner, 2026-11-22): **the oracle labels every clip, and the owner reviews a random sample plus every clip where the oracle and the app's verdict disagree.** Rejected alternatives were owner-checks-everything (caps the set at review time) and model-only labels (a weaker claim).

## Design

### Rules (owner approved the list, 2026-11-22)

The rules are chosen so the event switches on and off by itself within a day, which gives real positives and negatives in about 30 hours. Ten rules are proposed so that at least 8 survive. Rare events (flood, dangerous waves) are added only if a cam happens to show them. Ids must not clash with built-in ids or P53's ids.

| id | modality | detect (gist, builder writes final text as a user would) | cams |
|---|---|---|---|
| `bird-on-nest` | visual | A bird is sitting on or standing at the nest | eagle, osprey or hawk nest cams |
| `animal-at-waterhole` | visual | An animal is at the waterhole | African or US waterhole cams |
| `bees-at-hive` | visual | Bees are flying around or crawling on the hive entrance | beehive entrance cams |
| `people-on-beach` | visual | People are on the beach | beach and boardwalk cams (scored only: real people) |
| `boat-in-view` | visual | A boat or ship is in view on the water | harbour and river cams |
| `bird-at-feeder` | visual | A bird is at the feeder | feeder cams |
| `bear-in-river` | visual | A bear is in or beside the river | bear cams (dropped if offline in November) |
| `snow-or-rain` | visual | It is snowing or raining | mountain and park cams |
| `night-scene` | visual | It is night: the scene is dark or shown in black-and-white night vision | any cam (kept only if the owner does not find it trivial) |
| `birdsong` | audio | Birds are singing or calling | feeder or forest cams with live sound |

They go in `tools/harness/liveclips/custom-rules.json`, the same shape as P53's `clips/custom-rules.json`.

### Streams (`tools/livecap/streams.json`)

Each entry has:

- `id` and `url`: a YouTube live URL or a page/HLS URL that yt-dlp or ffmpeg can open.
- `rules`: the rule ids this cam can answer.
- `audio`: true if the stream has useful live sound.
- `license`: `{kind, source, attribution, checked}`. `kind` is one of `public-domain`, `cc0`, `cc-by`, `cc-by-sa`, or `scored-only`. `scored-only` is the default.
- `people`: true if identifiable people may appear. That forces scored-only.

The builder finds the cams (at least 10, so at least 8 record at once even if some go offline), checks each one's license on its own page, and records the evidence in `checked` (URL plus date). US federal sources (NPS, USGS, NOAA, USFWS) are public domain only when the page says the stream is produced by that agency. Partner-run cams on agency pages often are not. Cams run by explore.org, Cornell Lab and similar organisations are copyrighted: scored only.

### Pi pipeline (`tools/livecap/`, run on the Pi)

Three systemd user units under `~/hearthguard-live`. Lingering is already on (P53).

1. **Record** (`hearthguard-live-rec`): one supervisor that runs one ffmpeg per stream.
   - Each ffmpeg resolves the URL with yt-dlp (HLS URLs expire, so it re-resolves on every reconnect), then copies the stream into rolling 5-minute segment files with no re-encode.
   - A dead stream retries with backoff and is logged.
   - Bandwidth and disk (builder check, my call): record the lowest variant at or above 360p (at most 480p) plus audio, since clips are scaled to 640 anyway; about 1 Mbps per stream, about 10-15 Mbps for all.
   - Raw segments older than about 30 minutes are deleted once cut. Raw media never leaves the Pi.
   - It stops at the cutoff or at the disk floor (5 GB free, the same as P53's).
2. **Cut** (`hearthguard-live-cut`): for each finished segment of each stream, it cuts:
   - one clip at a random offset every ~5 minutes per stream (the baseline, which mostly gives negatives);
   - extra clips when ffmpeg's scene-change score shows a big change (events, which bring positives), at most one per minute per stream.

   Visual clips are 8 s, H.264, long side ≤ 640, with no audio. Streams with `audio: true` also get a 6 s mono mp3 from the same moment. Each clip gets a JSON sidecar: stream id, capture time UTC, cut reason (`periodic` or `scene`), and the stream's rules and license. A daily cap per stream (builder's call) stops one busy cam from flooding the set.
3. **Label** (`hearthguard-live-label`): it watches for new clips and sends each one to the oracle with the stream's rules.
   - **Oracle:** the strongest Gemini model available on Vertex in the quota project, confirmed at build time. It gets the whole clip (video, or audio for audio rules) plus each rule's detect sentence, and returns JSON per rule: `{match: true|false|"unsure", reason}`. "Unsure" clips are not scored.
   - The oracle also returns `people_visible: true|false` per clip (builder check, my call). A clip may be committed only if its stream is cleared **and** `people_visible` is false; a per-stream `people` flag alone is not enough.
   - The oracle prompt is independent of the app's cloud prompt. It is a careful labeller, not a home-safety camera.
   - Concurrency and backoff on 429 or 5xx are the builder's call. Every call is logged (model, latency, tokens) to a JSONL file for the Log.
   - It writes the label into the sidecar and appends the clip to the live review queue.
   - **Sampling:** a seeded random 20% per rule is marked `sampled`, with at least 5 per rule and both sides represented.
   - The labeller enforces the cutoff itself, before every call.

### Shared cutoff (owner, 2026-11-22: keep P53's 09:00 PT)

- P53's loop is left exactly as it is: it revokes the quota login on the Pi at **Mon 2026-11-23 09:00 PT**. P70 does not restart it or change its stop time.
- P70's Pi cutoff is **Mon 2026-11-23 08:45 PT**: recording, cutting and labelling all stop then (the labeller checks before every call). After it, the Pi makes no quota calls.
- If the 09:00 revoke has not happened by 09:15 PT (P53's loop died), P70's label unit revokes the account itself, as a second stop.
- The harness runs on the laptop through the quota Firebase web app (App Check debug token), not the Pi's gcloud login, so the final harness run may happen after 09:00 PT, before 23:59 PT.
- Backstop: the owner removes the Pi's access in the lab account's security settings afterwards, as in P53.

### Review (on the Pi)

- A copy of P53's review page and server is served from `~/hearthguard-live/review` on port **8791**, so P53's page on 8790 and `tools/clipgen/review/*` stay untouched. The builder copies the page into `tools/livecap/review/` and adapts it.
- The page shows the clip, the stream, the capture time and the oracle's label and reason. The buttons are Keep, Wrong and Unusable, with sampled clips first.
- After the harness run, disagreements (the app's verdict differs from the oracle's label) are pushed as flags and shown first.
- Wrong labels are flipped and Unusable clips are dropped. Table rows are recomputed from the same run's results, without a new quota call.

### Back to the laptop and the harness

- `tools/livecap/livecap.sh` has the commands `push` (code, units, streams.json and review page to the Pi; restart the units), `status` (units, streams up or down, clips per rule, labels per side, free disk), `fetch` and `flags <file>`.
- `fetch` builds the scored set:
  - It takes oracle-labelled clips, not Unusable or Unsure, with Wrong ones relabelled.
  - Per rule it takes up to about 30 positives and 40 negatives. It takes all positives up to the cap. Negatives are spread across streams and times of day, with scene-cut negatives first, because they are the hard ones.
  - Committed media cap (builder check, my call): at most about 25 MB of new files in `liveclips/` (about 15 cleared clips per rule side); further cleared clips go to `local/`.
  - Cleared clips (license not `scored-only`, stream `people` false, clip `people_visible` false) go to `tools/harness/liveclips/{visual,audio}/` (committed). Their entries go in `liveclips/manifest.json`, and each file is listed in `liveclips/LICENSES.md` with source, license, attribution and capture time.
  - Scored-only clips go to `tools/harness/liveclips/local/` (gitignored). Their entries go in `liveclips/manifest.local.json` (gitignored).
  - A clip whose stream has several rules carries labels for all of them.
- **Harness:**
  - `main.ts` also loads `tools/harness/liveclips/custom-rules.json`, merged with `clips/custom-rules.json`. Duplicate ids across the two files are an error.
  - It also loads `liveclips/manifest.json` and, when present, `liveclips/manifest.local.json`, appended to the clip list. Duplicate clip ids across the manifests are errors.
  - Missing optional files are not errors. The change stays small and additive.
  - Video entries use `frames` that match the app's live trigger (builder's call, e.g. 3 frames over the clip).
  - **Floor:** a rule enters the P70 table with **at least 5 positives and 10 negatives**. At least 8 rules must reach it. Below that, a rule is reported as "n below floor".
  - Tests (vitest, offline) cover:
    - the extra rule file merges, and a clash is an error;
    - both extra manifests load, and a missing local manifest is fine;
    - a duplicate clip id across manifests is an error;
    - every committed liveclips file is listed in `liveclips/LICENSES.md` and exists;
    - no committed liveclips entry has a `scored-only` or `people` source;
    - the existing manifest's planning output is unchanged.
- Python units get unit tests (stdlib `unittest`) for the parts without network: scheduling and cut decisions, sampling, fetch selection and license gating, and the cutoff guard.

### Cloud run and report (owner reviews Sun night and Mon morning)

- **Dry run, Sun 2026-11-22 night PT:** `npm --prefix web run harness:quota`, live custom rules selected, 1 repeat, over whatever is labelled by then. Disagreements go to the review page; the owner reviews them and the sample Sun night.
- **Final run, Mon 2026-11-23 about 10:00 PT** (after the Pi cutoff, laptop-side): over all clips labelled by 08:45 PT. The owner reviews its new disagreements Mon morning; the table is recomputed from the same run (no new call). Hard stop for any harness quota call: 23:59 PT Mon.
- The Log table uses P53's format plus columns for clips committed and scored only, and names the oracle model. Caveats: "labels from <oracle model>, owner-checked sample: n reviewed, x % wrong"; real cams, with night and weather mixed in.
- Run JSON in `docs/evidence/runs/2026-11-2x-p70-*-quota.json`, as in P53.

## Order (deadline first)

1. Sun afternoon: stream list (license checks), rules file, recorder; recording starts on the Pi at once.
2. Sun evening: cutter, then labeller (catches up on the backlog, then runs live); review page on 8791.
3. Sun night: harness change and tests, `livecap.sh fetch`, dry-run quota harness run; owner reviews sample and disagreements.
4. Mon 08:45 PT: Pi cutoff. Mon ~10:00 PT: final fetch and harness run, owner's disagreement review, final table, `/pick done P70`.

## Left to the builder

- Exact cams (≥ 10), detect sentences, oracle model and prompt, frame specs, caps, sampling rate within the stated bounds.
- Whether one supervisor or one unit per stream records. Use a systemd template or a Python supervisor, whichever is simpler.
- Dropping a rule whose cams go offline or that cannot reach the floor (with a Log note), as long as 8 remain.
