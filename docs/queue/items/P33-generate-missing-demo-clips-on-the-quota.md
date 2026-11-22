# P33 — Generate missing demo clips on the quota

Status lives in the index (`../README.md`), not here.

## Why

The owner has not filmed the staged fall or the attended fire (P04 is waiting). Without them P14 and P19 stay blocked. The quota account can generate them free, but only until **Mon 2026-11-23 midnight PT**; after that, use is billed to the owner.

## Sources

- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §10.4 (demo footage generation)
- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §3 (content rules: no third-party logos, licensed media)
- `docs/queue/items/P04-demo-footage-and-sounds.md` (the shot list is in the Log on branch `P04-demo-footage-and-sounds-items-p04-demo-f`)
- `docs/firebase.md` "Quota project"

## Decided

- Generate on the quota account only, and finish before 2026-11-23 midnight PT.
- The cat clip stays real footage filmed by the owner.
- Generated clips are disclosed as synthetic test footage in `assets/LICENSES.md`.
- This is asset tooling outside the app. Veo is not in Firebase AI Logic, so it is called directly; the app's runtime AI is unchanged.

## Open question

Which video model and API does the quota account allow (Veo on Vertex AI or the Gemini API)? Which prompts give clips that the harness scores correctly (Nano and cloud), at a size P14 can bundle?

## Done when

- The `fall` and `fire-attended` clips (at least 2 variants each) are delivered where P04 expects owner footage (`assets/.cache/owner/` in the P04 worktree), each under 5 MB.
- A harness run scores them: `person-fallen` matches on the fall clips, and the attended-fire clips give `unattended-fire` no match with `personPresent` true.
- `assets/LICENSES.md` (on the P04 branch) lists them as synthetic, with the model and date.
- The generation script is in `tools/clipgen/` with a README, and no account address or secret is in the repo.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-21: added by `/superbrainstorming` after a review of the Devpost site (spec §10).
- 2026-11-21 (done): spec `docs/superpowers/specs/2026-11-21-p33-generate-demo-clips-design.md`, plan `docs/superpowers/plans/2026-11-21-p33-generate-demo-clips.md`.
  - **Model/API (open question):** Vertex AI `veo-3.1-fast-generate-001` (`predictLongRunning`, inline bytes) on `fbailogic26vrt-3058`, via gcloud configuration `hearthguard-quota` (owner signed in as the lab account once; Vertex AI API turned on). 8 s, 16:9, 720p, no audio. Five clips plus four attended retries, about 9 generations.
  - **Tooling:** `tools/clipgen/generate.py` (Python stdlib; `jq` is not installed) + `prompts.json` + README; `bash tools/clipgen/generate.test.sh` → 12/12 ok (fake curl: dry-run body, write, audio stripped, skip/force, deliver, filtered, error, no token, unknown name).
  - **Prompts:** "security camera footage" wording made Veo draw a camcorder HUD (REC, text) and labelled candles on the attended clips; the "static wide shot from a fixed tripod" wording gave clean frames. Falls were clean first time (two have a fisheye ring).
  - **Delivered** to `.worktrees/P04/assets/.cache/owner/`: `fall`, `fall-b`, `fall-c`, `fire-attended` (fireplace), `fire-attended-b` (candle), 1.3–2.5 MB each. The fireplace is the primary because Nano missed the candle flame.
  - **P04 branch:** commits `0a250cf` (LICENSES rows marking `demo/fall.mp4` and `demo/fire-attended.mp4` as synthetic, `veo-3.1-fast-generate-001`, 2026-11-21; Log line) and `1360e59` (`build.sh` lengthens the 8 s clips to the 10–20.5 s `check.sh` range: fall holds its last frame to 12 s, fireplace plays twice with a 1 s crossfade to 15 s). `bash assets/check.sh`: all OK except `cat-counter` (owner), 3.7 MB total.
  - **Harness** (`tools/harness/clips/visual/gen-*.mp4`, 76–168 KB, built by `build-generated.sh`; manifest + LICENSES rows; `npm --prefix web run test:harness` → 44/44):

    | run | person-fallen | fire-attended | presence |
    |---|---|---|---|
    | cloud `gemini-3.5-flash-lite` prompt v2 (quota, $0.0068) | 3/3 | 2/2 | — |
    | on-device Nano, device prompt v2 | 3/3 | 1/2 (candle missed) | 17/17 frames (8/8 on attended clips) |

    The attended clips never satisfy `unattended-fire`: a person is present in every frame, so the "nobody seen" gate stays closed. They are labelled `fire-attended` only, because the harness's two fire rules share one question and presence is scored in its own row (final-review ruling).
  - **Final review** (fresh reviewer, opus): 0 Critical; 1 Important declined with that reason; 6 minors deferred (README names `build.sh` instead of `build-generated.sh`; poll errors surface only after a timeout; a timeout does not save the operation so a rerun pays again; partial ffmpeg output blocks a retry; token on curl's command line; corrupt base64 raises).
