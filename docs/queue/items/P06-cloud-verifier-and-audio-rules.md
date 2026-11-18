# P06 — Cloud verifier and audio rules

Status lives in the index (`../README.md`), not here.

## Why

This is the cloud half of hybrid. It is ordered early so that prompt tuning lands inside the Sprint 2 quota window (about 2026-11-19 to 2026-11-22).

## Sources

- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §5.3 (cloud check)
- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §5.2 (audio built-ins)
- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §7 (quota window)
- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §9 (harness recommended)

## Decided

- `ONLY_IN_CLOUD`; the model name comes from Remote Config (default `gemini-3.5-flash-lite`).
- Audio rules always go to the cloud, using a ~5 s clip.
- A cloud "no" downgrades or cancels the event.

## Open question

Should visual confirmation use multiple frames or a short clip? Which model? What audio format and length? How are the built-in prompts tuned?

## Done when

- A cloud verifier module confirms or rejects a visual candidate from 3–5 frames, and classifies audio clips for baby crying and smoke alarm. It returns the verdict, confidence and a one-sentence alert text.
- A replay harness in `tools/harness` runs the verifier over labelled clips (P04's clips, plus extras) and prints precision and recall per rule. The results are logged in the item Log.
- The model name and prompt version are read from Remote Config.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-18: **harness results** (`tools/harness`, Chrome, App Check debug token `p06-harness`; 27 clips: 13 visual, 14 audio). Live spend for all of P06: **$0.0999 of the $1.50 cap**.
  - Baseline, v1, `gemini-3.5-flash-lite`:
    - visual: unattended-fire 6 TP, 0 FP, 0 FN, 7 TN (100% precision / 100% recall). It got the LED candles, steam, fairy lights and the tree before ignition right.
    - audio: smoke-alarm 67% / 100% (microwave beeps and the kettle whistle were false alarms at 0.98–0.99); baby-crying 80% / 100% (the cat meow was a false alarm).
  - v2 (lookalike guidance per audio rule), flash-lite: smoke-alarm 67% / 100%; baby-crying 100% / 100%.
  - v2, `gemini-3.8-flash`:
    - First attempt: every call got HTTP 400, because `thinkingLevel MINIMAL` is not supported by that model. **That would have failed every cloud check under the deployed Remote Config model.** Fixed with a per-model level and a retry without a level.
    - After the fix: smoke-alarm 100% / **50%** (a real alarm was heard as a "squeaking dog toy"); baby-crying 100% / 75%; p50 5.1 s against 2.0 s on flash-lite.
  - v3 (smoke-alarm beep checklist), flash-lite: smoke-alarm 67% / 100%; baby-crying 75% / 75%. No better, so v3 is kept only for reproducibility.
  - **Final: v2, flash-lite, 2 repeats (56 calls, $0.0475):**

    | rule | TP | FP | FN | TN | precision | recall | p50 | p95 | errors |
    |---|---|---|---|---|---|---|---|---|---|
    | unattended-fire | 11 | 0 | 0 | 14 | 100% | 100% | 1.9 s | 4.0 s | 1 (timeout) |
    | person-fallen | 0 | 0 | 0 | 2 | – | – | 2.6 s | 3.4 s | 0 (n too small) |
    | smoke-alarm | 8 | 4 | 0 | 16 | 67% | 100% | 2.3 s | 3.4 s | 0 |
    | baby-crying | 7 | 0 | 1 | 20 | 100% | 88% | 2.3 s | 3.4 s | 0 |

  - **Picked:** `gemini-3.5-flash-lite` with cloud prompt v2.
    - Reason: on a safety alarm, a miss is worse than a false alarm. Flash-lite caught every alarm; 3.8-flash missed half of them, and it is 2.5× slower and about 2.5× the price.
    - Set as the code defaults and as the `remoteconfig.template.json` defaults. **Not deployed:** the live Remote Config still says `gemini-3.8-flash` (now safe thanks to the fallback). The next `hosted:firebase` deploy or the owner should switch it.
  - **Thresholds:** left at 0.5. Confidences are bimodal (≤ 0.05 or ≥ 0.98), so thresholds cannot fix the remaining errors.
  - **Known limits for P07/P08:**
    - The cloud cannot tell microwave beeps or a kettle whistle from a smoke alarm. P07's audio trigger should pre-filter on the alarm's signal: ~3 kHz, the T3 timing, and separate beeps rather than a continuous tone.
    - A faint baby cry can be mistaken for a cat.
    - Person-fallen and fire-attended are unmeasured until the owner's P04 footage arrives. Rerun the harness then.
  - Cost per call (real): visual ≈ $0.0011, audio ≈ $0.0005. The dry-run estimates are about 2× higher on purpose.
- 2026-11-18: **done.**
  - Spec: `docs/superpowers/specs/2026-11-18-p06-cloud-verifier-and-audio-rules-design.md`.
  - Plan: `docs/superpowers/plans/2026-11-18-p06-cloud-verifier-and-audio-rules.md`.
  - Session: `f8957181` (prefix of the Claude Code session id; the full UUID trips `check-secrets.sh`).
  - **Changed:**
    - `web/src/inference/cloud/`: prompts v1–v3 (default v2), JSON schemas with a strict parser, a Remote Config loader, a verifier (`verifyVisual` with 1–5 frames, `classifyAudio` as one batched call, a timeout, typed failures, a per-model thinking level with fallback), `decide` / `toCloudVerdict`, and a README for P08.
    - `tools/harness/`: a Vite page in Chrome with a manifest, metrics, a $1.50 budget guard, dry run and pricing, plus 27 licence-checked clips (`clips/LICENSES.md`, `clips/build.sh`).
    - `remoteconfig.template.json`: `cloud_model_name` = `gemini-3.5-flash-lite` and `cloud_prompt_version` = 2. **Not deployed.**
  - **Tests:**
    - `npm --prefix web test`: 17 files, 159 tests passed.
    - `npm --prefix web run test:harness`: type check clean; 4 files, 31 tests passed.
    - `npm --prefix web run build`: OK.
    - Live harness results are in the entry above. Live spend was $0.0999.
  - **Final review** (fresh reviewer, opus): no Critical findings. Fixed: the audio MIME codec suffix, the README import paths, a 5 s Remote Config fetch timeout with merged defaults, and the budget's NaN reset and cross-tab sharing.
  - **Deferred minors:**
    - the harness `/repo` middleware can crash on a malformed URL (`URIError`);
    - blocked replies are charged $0 in the harness;
    - the dry-run output-token estimate is low for thinking models;
    - parseAudio's comment should say "first valid duplicate";
    - consider renaming `LATEST_PROMPT_VERSION` → `DEFAULT_PROMPT_VERSION`.
