# P16 — Extra built-in rules (stretch)

Status lives in the index (`../README.md`), not here.

## Why

More breadth for impact, if time allows by 2026-11-27.

## Sources

- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §5.2 (built-in table: glass breaking, call for help, stove left on)

## Decided

- These are stretch goals: drop them on 2026-11-27 if they are not done.

## Open question

Which of glass breaking, call for help and stove left on are worth adding, and how do their prompts test?

## Done when

- Each added rule passes the P06 harness on labelled clips, with results logged.
- Each one appears as a built-in in the hub.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

### 2026-11-19: closed as done. Both rules were scored and ship switched off (owner's decision).

- **Scope:** glass breaking and call for help. Stove-left-on is out, saved as its own stretch item.
  - Spec: `docs/superpowers/specs/2026-11-19-p16-extra-built-in-rules-design.md`.
  - Plan: `docs/superpowers/plans/2026-11-19-p16-extra-built-in-rules.md`.
- **Clips:** 14 new audio clips in `tools/harness/clips/`, all CC0 or generated from CC0 (`LICENSES.md`, `build.sh`).
  - Every audio clip is labelled for all 4 audio rules.
  - The manifest test now requires at least 3 positives and 3 negatives for glass-breaking and call-for-help.
- **Harness runs:** all 4 audio rules batched per call, as in the hub, 2 repeats, threshold 0.5. The bar is precision ≥ 0.8 and recall ≥ 0.67.

  | run | model / prompt | glass P / R | help P / R | baby P / R | smoke P / R | $ |
  |---|---|---|---|---|---|---|
  | 1 | 3.8-flash / v2, original glass clips | 100 / 33 | 100 / 88 | 100 / 83 | 100 / 43 | 0.077 |
  | 2 | 3.8-flash / v2, real window and bottle clips | 88 / 70 | 86 / 75 | 100 / 88 | 60 / 43 | 0.081 |
  | 3 | **3.5-flash-lite / v2** (+ TV negative) | 83 / **50** | 83 / **63** | 100 / 100 | 67 / 100 | 0.045 |
  | 4 | 3.5-flash-lite / v4 | 90 / 90 | 100 / **63** | 100 / **75** | 67 / 100 | 0.047 |

  - Run 1's glass sources were thin sound-effect samples, heard as a hiss and clicks. They were replaced by real recordings, and that swap is logged here.
  - The final review pointed out that runs 1 and 2 used the live Remote Config model (3.8-flash), but P06 chose flash-lite, so runs 3 and 4 used flash-lite.
  - **Misreadings on flash-lite:** it heard a bottle smash as "a heavy object hitting the floor" and said no, although the rule covers crashes. It heard a wordless scream as "animal sound", and matched children squealing as a call for help. In other calls it named unrelated sources outright (for example "microwave beeping" for a help shout).
  - P16 spent $0.25 in total, within the $1.50 cap. The P06 total is now $0.35.
- **Owner decision (2026-11-19):** ship both built-ins **disabled** on flash-lite with v2.
  - Cloud prompt v4 (glass and help "what counts" lines) is kept in `CLOUD_PROMPTS` but is not `LATEST_PROMPT_VERSION`, because it regresses baby-crying.
  - *Done when* is partly met. The rules are scored and logged. They are not on in the hub, by decision.
- **Bug fixed:** `web/src/inference/router/audio.ts` audio decisions now carry `decidedRuleIds`.
  - Before, the hub tile labelled every audio match with the first rule asked about, so a glass break showed "Smoke alarm beeping".
  - Test: "names the matched rules in decidedRuleIds…", RED then GREEN.
- **Live check** (before the switch-off), on the emulators as a guest hub, using a video-URL source carrying the clip audio: a glass clip produced the "Glass breaking or loud crash" event and tile label, and a help clip produced "Someone calling for help" (critical).
- **Tests:** `npm --prefix web test` passes 778/778 across 75 files. `npm --prefix web run test:harness` passes 31/31. `tsc --noEmit` is clean.
- **Final review** (fresh reviewer, opus):
  - No Critical findings.
  - Both Important findings were accepted: re-score on flash-lite, and add a TV negative.
  - Minors are deferred:
    - Audio `decidedRuleIds` is filled before the cooldown and smoke-pattern hold, so a confirmed-but-held smoke-alarm can briefly lead the tile.
    - Stale comments in `stats.ts:33` and `routerPort.ts:47` say "frame/vision only".
    - The two "far" clips are derived from other positives.
    - `room-tone` once matched glass on 3.8-flash.
