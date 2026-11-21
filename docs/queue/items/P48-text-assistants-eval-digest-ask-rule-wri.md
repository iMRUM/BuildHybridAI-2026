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
