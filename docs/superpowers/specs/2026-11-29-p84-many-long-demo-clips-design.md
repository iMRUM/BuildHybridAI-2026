# P84 — Many long demo clips per scenario, with a shuffle button

Item: `docs/queue/items/P84-many-long-demo-clips-per-scenario-with.md`. Date 2026-11-29.

Session lines (keep):
- You are already in this item's isolated worktree (`.worktrees/P84`). Do not create another worktree (skip `superpowers:using-git-worktrees`).
- When reaching `superpowers:finishing-a-development-branch`, run `/pick done P84` first.
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute <spec path>` in place of `superpowers:writing-plans`.

## Intent

Judges open "Try the demo" with only Chrome. Today each of the four demo cameras loops one bundled clip, so a judge sees one staged scene per rule. The owner wants **as many clips as possible, each as long as possible, looking authentic**, with a **shuffle** button on each camera, so a judge can test the same rule on different scenes. The owner also wants **new scientific, educational and environmental scenes**, each as its own camera with a rule that fires on it (owner, 2026-11-29), so judges see Hearthguard catch things beyond the home.

Success: a judge presses shuffle on any demo camera, gets a different long realistic clip, and the camera's rule still fires on it.

## Goals

1. A Pi-side generator that produces long (target 64 s), realistic Veo clips for 8 scenarios, round-robin, until the quota stop time.
2. A Pi-side watcher that uploads each finished clip to the owner's Google Drive as soon as it lands.
3. Clips that pass an automatic quality gate are published to Cloud Storage on `hearthguard-2026` and listed in a manifest the hosted demo reads, with no redeploy per clip.
4. Four new demo cameras, each with a seeded custom rule.
5. A shuffle button on every demo camera.

## Non-goals

- No change to the detection pipeline, the router or the rules engine.
- No new built-in rules: the new scenes use seeded **custom** rules.
- No YouTube or third-party footage (only hackathon-allowed tools).
- Not the demo video (P19) or the hub layout (P83).

## Anti-goals

- A clip that looks fake (morphing objects, impossible physics, on-screen text) shown to a judge. That is worse than fewer clips.
- A shuffled clip on which the camera's rule never fires.
- Any credential in the repo, the manifest or the logs. The lab password from the request is never written anywhere.
- Running generation on the laptop.

## Constraints

- Quota: the Sprint 3 lab project `fb-ailogic26vrt-3323` (gcloud config `hearthguard-quota`, already signed in on the Pi) is free until **2026-11-30 14:00 PT**. That is also the submission deadline. `generate.py`'s existing deadline guard and `CLIPGEN_STOP_AT` apply. Tokens are 1-hour access tokens minted per request (memory: RPi for heavy generation).
- Veo: one call makes at most 8 s. Vertex "extend" adds about 7 s per call to a Veo-made clip (input 1–30 s, 24 fps, 720p). The docs list it under `veo-3.1-generate-preview` / `veo-3.1-fast-generate-preview`.
- The judged app stays on `hearthguard-2026`. Storage there is billed, but the size is small (estimate: 8 scenarios × ~10 clips × 10 MB ≈ 0.8 GB stored, light egress).
- Hackathon rules: synthetic media listed in `LICENSES.md` with model, date and prompt; English UI.
- `web/src/ui/hub` is being changed by P83 (in progress). P84 touches it with one optional slot only, and lands after P83 or rebases onto it.

## Approaches (owner picked A, 2026-11-29)

- **A. Cloud Storage plus a manifest (picked).** The Pi uploads gated clips to a public-read `demo-clips/` prefix in `hearthguard-2026`'s bucket, with CORS for the app origins, and rewrites `demo-clips/manifest.json`. The hub fetches the manifest, and new clips show up without a redeploy. Git keeps prompts and `LICENSES.md` only. **This is a deliberate exception** to "canonical copy in `assets/generated/<item>/`" for the media files: their canonical copies are in Drive and Storage (owner approved, 2026-11-29). `assets/generated/P84/` holds `LICENSES.md` and `README.md`.
- **B. Bundled in Hosting, as today.** Rejected: about 3 clips per scenario of 30 s or less to keep git and deploys sane, and a redeploy per batch. That works against "as many, as long as possible".
- Also considered: a "free-play" camera with footage only. Rejected by the owner: the scenes would prove nothing without a rule.

## Scenarios

The camera ids are fixed. The existing four keep their ids, and their bundled clip stays as the default (clip 0), so the demo works if Storage or the manifest fails.

| scenario id | camera (id, room) | rule that fires | event in the clip |
|---|---|---|---|
| `fire` | `demo-living`, Living room | built-in unattended fire | a pan or wastebasket fire grows in an empty room |
| `cat` | `demo-counter`, Kitchen | seeded custom "Cat on the kitchen counter → bark" (exists) | a cat jumps onto and walks on the counter |
| `fall` | `demo-hallway`, Hallway | built-in person fallen | an adult trips and stays on the floor |
| `baby` | `demo-nursery`, Nursery mic (audio) | built-in baby crying | a baby starts crying (Veo audio; the audio track is extracted to mp3/m4a) |
| `lab` | `demo-lab`, Science lab | custom "Fire or liquid boiling over on the lab bench" → siren + push | a beaker boils over, or a small bench fire starts |
| `classroom` | `demo-classroom`, Classroom | custom "A person collapsed on the classroom floor" → push | a teacher or adult student collapses (adults only: `personGeneration: allow_adult`) |
| `hillside` | `demo-hillside`, Hillside | custom "Smoke or flames on the hillside" → push | wildfire smoke rises on a dry hill |
| `creek` | `demo-creek`, Creek | custom "Water flooding over the creek banks" → push | the creek rises over its banks onto the path |

Each scenario has **several prompt variants** (different home, lighting, camera angle, time of day, season) in `tools/clipgen/p84_prompts.py`. Each variant is a script of segments: segment 1 sets the normal scene from a fixed security-camera angle (static camera, wide lens, slight sensor noise, no text). The event starts in segment 2 or 3 and **persists to the end**, so a looping clip shows the event for most of its length.

## How the long clip is made

Per clip, on the Pi:

1. **Base:** text-to-video, 8 s, 720p, 16:9, `generateAudio` true for `baby` and for any scene where sound is useful.
2. **Extend:** feed the clip so far to Veo extend with the next segment's prompt. Repeat until the target length: default **64 s** (1 base + 8 extensions), `--target-sec` overrides, and the maximum is what Veo accepts. Why 64 s, not ~148 s: long chains drift. The quality gate (below) decides whether a longer default is worth it after the first clips are seen.
3. **Fallback**, if extend is refused for the model or the account (checked first, in a one-clip spike): chain **image-to-video** instead. Take the last frame of each 8 s shot as the first frame of the next, then join them with ffmpeg. This is the same continuity idea with a visible seam risk.
4. **Encode:** ffmpeg to H.264 720p, CRF tuned to about 10 MB per minute, `+faststart`. Audio-only scenarios also get an `.m4a`.
5. **Atomic finish:** write to `work/`, then `mv` into `final/<scenario>/<clip>.mp4`. Only complete files ever appear in `final/`.

Workers: parallel clips (default 3, the same as the autogen runner), round-robin across scenarios, so every scenario reaches 3 clips before any reaches 4. A failed or refused segment retries once, then the clip is abandoned and logged. The runner stops at `CLIPGEN_STOP_AT` (default 2026-11-30T14:00-08:00 minus a margin, `13:30 PT`) or the disk floor. At the stop time it revokes the lab account on the Pi, like `autogen.sh`.

## Quality gate

Each finished clip is checked by Gemini (`gemini-3.1-pro-preview` on the lab quota, video input), reusing `tools/mediagen/critique.py`'s pattern. It is asked:

- Does it look like real security-camera footage, without morphing, artifacts, on-screen text or impossible physics? (score 1–5)
- Is the scenario's event clearly visible (or audible) for at least the last third?

The event question uses the camera's **actual rule text** (the seeded custom rule's `detect`, or the built-in's condition), plus the built-in's preconditions. For `fire`, nobody is in the room at any point, because the rule only fires when the room is empty. For `fall`, the person stays down for at least the last 10 s. Running the real rule engine headless on the Pi is out of scope (builder's call: too big for the gain). Verification step 5 covers the real rule once per scenario.

Pass means realism ≥ 4 and the event is yes. Passing clips are published (next section). Failing clips stay on the Pi and in Drive under `rejected/`, so the owner can still see them. The owner can unpublish any clip by running `tools/clipgen/p84_publish.sh remove <clip>`.

Why a gate: the anti-goal of fake-looking clips, and the owner's prior practice of reviewing Pi clips (memory: P45). A gate lets clips go live overnight without the owner at the screen.

## Publish to Storage (Pi)

- Bucket: `hearthguard-2026`'s default Storage bucket, prefix `demo-clips/<scenario>/<clip>.mp4`, plus `demo-clips/manifest.json`.
- **Freeze at the deadline (owner, 2026-11-29):** `p84_publish.sh` and its `remove` refuse after **2026-11-30 14:00 PT**, so judges see a fixed set. Drive uploads of clips already made keep running.
- Audio-only scenarios (`baby`): the manifest's `file` is the `.m4a`. `FileSource` plays it in the same `<video>` element, as it does the bundled mp3. If the spike shows extend drops Veo audio, `baby` clips use the image-to-video chain with audio on each shot.
- Manifest shape: `{ "version": 1, "updated": "<iso>", "scenarios": { "<scenario>": [ { "file": "<scenario>/<clip>.mp4", "sec": 64, "title": "<short scene name>" } ] } }`. The Pi is its only writer. It rewrites the whole file after each published clip (read, merge, upload with `Cache-Control: no-cache`).
- `storage.rules`: add `match /demo-clips/{path=**} { allow read: if true; allow write: if false; }`. Writes come only from the Pi's server credential, which bypasses rules.
- CORS on the bucket for `GET` from the hosted origins and `localhost` dev, because `FileSource` sets `crossOrigin = "anonymous"` and draws frames.
- **Pi credential for `hearthguard-2026` (amended, owner, 2026-11-29):** no key file and no owner account on the Pi (owner's standing rule). Instead, the **lab account** the Pi already uses is granted `roles/storage.objectAdmin` on the `hearthguard-2026.firebasestorage.app` bucket only. The binding was made 2026-11-29 from the laptop and verified with a Pi write and delete. `p84_publish.sh` runs on the Pi with `--configuration hearthguard-quota` and touches only `demo-clips/`. The binding is removed after the 14:00 PT freeze (cleanup step in the README), and the runner revokes the Pi login at its stop time.

## Upload to Drive as each clip arrives (Pi)

- Destination: the **owner's personal Google Drive** (the existing rclone remote `hearthguard-drive`, signed in with the owner's own account), never the lab account's Drive (owner, 2026-11-29). Every clip, passed or rejected.
- New `tools/drive-upload/p84-watch.path` plus `p84-watch.service`, systemd user units. The path unit uses `PathChanged=` on the generator's `final/` and `rejected/` directories, and `MakeDirectory=yes`.
- The service runs `rclone copy <out> hearthguard-drive:"Hearthguard generated assets/raw/hearthguard-p84" --min-age 5s`. That uses the existing remote and `drive.file` scope, and copies only new files. Because files arrive by atomic `mv`, a clip is never uploaded half-written. A burst of arrivals coalesces into one run, and rclone picks up all of them.
- Installed by `tools/drive-upload/install.sh p84` (a new subcommand). The 2-hour timer stays as the backstop, and its folder list gains the P84 output dir.
- Done means a clip appears in Drive within about 1 minute of landing in `final/`.

## App changes

- `web/src/demo/catalog.ts`:
  - The four new `DemoSource` entries.
  - Each source gets a `scenario` id.
  - The bundled clips are clip 0 for the old four. The new four have no bundled clip: if the manifest has none yet, the tile shows "Clips are still being generated", via the existing `UnavailableSource` reason.
- `web/src/demo/clips.ts` (new):
  - Fetches the manifest once per hub load from the Storage public URL (built from the Firebase config's `storageBucket`).
  - Caches it in memory and falls back to bundled-only on any error.
  - `clipsFor(scenario)` and `nextClip(sourceId)` pick a random clip that is not the current one.
  - The current choice per camera is kept in `sessionStorage`, so a reload keeps it.
- `web/src/sources/file.ts`: `demoClipUrl(id)` returns the current choice for the camera, and shuffle restarts that camera's `FileSource` with the new URL (the same path as re-picking a file).
- `web/src/demo/DemoShuffle.tsx` (new): a small icon button with the label "Shuffle clip" (accessible name and tooltip), shown on demo cameras only. Pressing it picks the next clip and restarts the source. It shows the clip's title and its "n of N" for a moment.
- `web/src/ui/hub` (the last task, separate): one optional `tileExtra` render slot on the camera tile, filled by `HubScreen` with `<DemoShuffle>` for guest households. This is the only hub touch. If P83 is still unmerged when this task starts, the slot is added on this branch against `master`, and P83 rebases. Clips and the new cameras do not wait for it.
- `web/src/demo/seed.ts`:
  - Seeds the four new sources and their four custom rules (ids `demo-lab`, `demo-classroom`, `demo-hillside`, `demo-creek`; cooldown `DEMO_COOLDOWN_SEC`).
  - Their rooms are counted as empty (as `demo-living` is).
  - The `MARKER` source is still written last.
  - Households seeded before P84 have the marker already: the seed adds the missing new sources and rules when the marker exists but they do not (idempotent).
- Tests: catalog, clip picker (no repeat, fallback on manifest error, sessionStorage), seed (new sources and rules, upgrade of an old seed), DemoShuffle (shows only on demo cameras, restarts the source).

## Files on the Pi side (repo)

- `tools/clipgen/p84_prompts.py`: scenarios, variants and segment scripts (unit-tested: every scenario has ≥ 3 variants, every variant's event starts by segment 3, no on-screen text terms).
- `tools/clipgen/p84_long.py`: base plus extend chain, fallback, encode, atomic finish (unit-tested with a fake Vertex, like `generate.test.sh`).
- `tools/clipgen/p84_gate.py`: the Gemini check.
- `tools/clipgen/p84_publish.sh`: upload, manifest merge, `remove`.
- `tools/clipgen/pi/p84-autogen.sh` plus `hearthguard-p84-autogen.service`: the round-robin runner, stop time, disk floor, revoke (modeled on `autogen.sh` and its test).
- `tools/drive-upload/p84-watch.{path,service}`, `install.sh p84`.
- `assets/generated/P84/LICENSES.md` (generated from the published manifest plus prompts: file, model, date, prompt id) and `README.md` (where the media lives and why).
- `tools/clipgen/README.md`: a P84 section with setup (service account, CORS, units), run, stop and cleanup.

## Verification

1. **Spike first** (one clip, on the Pi): extend works on the lab account, or the fallback is chosen. Record which, and the real seconds and MB, in the item Log.
2. Unit tests pass (`python3 -m pytest tools/clipgen`, the shell tests, `npm test` in `web/`).
3. On the Pi: the runner is running. The first clip appears in `final/`, then in Drive within about 1 minute, then in the manifest if it passed the gate.
4. Local dev against the emulators plus the real manifest: shuffle cycles clips on each demo camera, and the new cameras show their clips.
5. Hosted, the real rule check (`hosted:firebase` is not in P84's touches; deploying the rules, CORS and app is a step the owner approves): a fresh guest demo shows 8 cameras, shuffle works, and each new rule fires at least once on a published clip (seen in the hub timeline).
6. ≥ 3 published clips per scenario before the owner records P19.

## Left to the builder

- Exact prompt wording and variants, the CRF value, and the worker count.
- Whether the gate's Gemini call uses inline video or a GCS URI (size).
- The tile slot's exact name and placement inside P83's tile.
- The order of tasks, beyond: the spike first, and the Pi pipeline before the app changes (clips take hours; the app work runs while they generate).
