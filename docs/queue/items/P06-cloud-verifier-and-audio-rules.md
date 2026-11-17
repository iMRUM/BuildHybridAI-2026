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
