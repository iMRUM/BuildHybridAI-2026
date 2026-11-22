# P48 — Text assistants eval (digest, Ask, rule writer)

Status lives in the index (`../README.md`), not here.

## Why

P36 and P37 were tuned by hand on a few examples. A larger graded set picks the cheapest cloud fallback model that is still good enough, and shows where Nano and cloud answers differ, before judges type their own rules.

## Sources

- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §10.3 (text assistants with `PREFER_ON_DEVICE`)
- `web/src/inference/text/README.md`, `web/src/inference/text/prompts.ts`, `web/src/inference/text/rulePrompt.ts`, `web/src/inference/text/fixtures.ts`
- `docs/queue/items/P36-away-digest-and-ask-your-home-prefer-on.md`, `docs/queue/items/P37-plain-english-rule-writer.md` (Logs)

## Decided

- Owner, 2026-11-21: approved.
- Quota project `fbailogic26vrt-3058` is free only until Mon 2026-11-23 23:59 PT; nothing may run on it after that (billed). The judged app stays on `hearthguard-2026`.
- Case generation and any LLM grading run on the quota; Nano runs locally in Chrome.

## Open question

How are free-text answers graded: fixed checks (valid JSON, right sources, actions, severity, mentions the right events) plus a Gemini judge on the quota? Which 2-3 cloud models are compared?

## Done when

- At least 40 rule-writer cases and 20 digest or Ask-your-home cases (with event logs), each with expected properties, in the repo.
- Scores for Nano and 2-3 cloud models, with cost per answer, in this Log and the knowledge log.
- Any prompt or model change found is merged, and `npm --prefix web test` passes.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-21: added by `/superbrainstorming` (quota push: more eval cases, best results at the lowest price, before the quota ends Mon 2026-11-23 23:59 PT).
- 2026-11-22: **done.** Spec `docs/superpowers/specs/2026-11-21-p48-text-assistants-eval-design.md`, plan `docs/superpowers/plans/2026-11-21-p48-text-assistants-eval.md`. `tools/texteval` (Chrome page, port 5181, quota) with 48 rule-writer and 23 digest/Ask cases (`tools/texteval/cases/`). Judge `gemini-3.8-flash`, temperature 0.
  - **Fixes (each with a unit test from the failing case):** digest/Ask prompts say "Do not greet or sign off"; new `tidyAnswer` (`web/src/inference/text/tidy.ts`) drops a leading greeting and a trailing "the log covers…" sentence, applied in `DigestCard` and the eval; Ask prompt: no events in a room/window means "nothing was detected", "I don't know" only for things no rule watches; rule-writer prompt names non-rules (weather, stock market, emails, reminders, greetings), stated cooldowns and backup contacts; `parseRuleDraft` reads "clap to … if", "chime everywhere when", stated cooldowns ("once an hour" → 3600), "call my backup contacts" → escalate (+push), and rejects questions, greetings and reminders whatever the model says.
  - **Scores** (pass / cases; cost per answer from real tokens; p50 latency). Before = `results/2026-11-21-baseline-*.json` (cloud mostly 429 errors, fixed by retries and cached App Check tokens); after = `results/2026-11-22-after-fixes-all.json` (rules) and `results/2026-11-22-after-ask-fix-logs.json` (digest/Ask):

    | target | rules before → after | digest/Ask before → after | $/answer (rules, logs) | p50 |
    |---|---|---|---|---|
    | Nano (×2) | 72/96 → 89/96 | 21/46 → 25/46 | free (on device) | 2.0–2.3 s |
    | gemini-3.5-flash-lite (shipped) | 45/48 → 47/48 | 12/23 → 23/23 | $0.00039, $0.00019 | 0.8–0.9 s |
    | gemini-3.1-flash-lite | (429s) → 48/48 | (429s) → 21/23 | $0.00027, $0.00012 | 1.0 s |
    | gemini-3.8-flash | 40/48 → 48/48 | 11/23 → 22/23 | $0.0015, $0.0036 | 6.3–6.8 s |
    | gemini-2.5-flash-lite | 404: retired on Firebase AI Logic | | | |

    Judge cost ≈ $0.0016 per graded digest/Ask answer.
  - **Model decision:** keep `gemini-3.5-flash-lite` for text (no `text_model_name` key). 3.1-flash-lite is about 30% cheaper and within one case, but an older model (2.5-flash-lite is already gone); 3.8-flash is 4–19× dearer and 7× slower for no gain.
  - **Nano known limits** (the cloud fallback is not used when Nano answers): digest/Ask 54%: over-long answers, invented absence windows/dates (d01, d05), and on a12 it now answers "no back-door events" without "I don't know". Rules: r29, r35, r45, r46 still miss on some repeats.
  - Tests: `npm --prefix web test` 123 files, 1369 passed + 1 expected fail; `npm --prefix web run test:texteval` 61 passed; `tsc -p web` clean.
  - Session: this chat (`claude --resume c7cd4544-0c61-4b76-a1f1-889a08fd8c56`); earlier work in session_015CvHAX1WtERQZcxSbT9jPN.
