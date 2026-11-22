# P67 — Text-eval case for partial reach

Status lives in the index (`../README.md`), not here.

## Why

P65 made the digest and Ask say "reached 1 of 2 backup contacts" and tally partial reach apart. The digest's first sentence is built in code, but free-form Ask answers come from the model. When every escalation in the window is partial, the header reads "Escalated to backup contacts: 0. Partly reached backup contacts: 1.", and a small model might shorten that to "nothing was escalated" or claim the alert went to the backups in full. No text-eval case covers partial reach, so nothing would catch that.

## Sources

- `web/src/inference/text/compact.ts` (`reachCounts`, `escalationOutcome`, `eventStatusWords`, the header tally)
- `web/src/inference/text/pick.ts` (`renderDigest`, `lineSentence`)
- `tools/texteval/cases/logs.json`, `tools/texteval/src/cases.ts` (how a case builds events, and whether it can set `escalationRecipients`)
- `docs/queue/items/P65-digest-says-which-backups-were-reached.md` Log (deferred minors)

## Decided

- Count only: no names in prompts (P65, owner).
- Fold in P65's minor tidy: `compact.ts` computes `reachCounts` twice (in `escalationOutcome` and in `eventStatusWords`). Return the counts from one function.
- Owner approved queueing this (2026-11-22, "go ahead with your recommendations").

## Open question

Which cases? One digest and one Ask ("Were my backup contacts told about the fire?") on a 1-of-2 escalation are the minimum. Should there also be a case where partial and full escalation are mixed? Does the case format need a new `escalationRecipients` field?

## Done when

- At least one digest case and one Ask case on a 1-of-2 escalation are in `tools/texteval/cases/logs.json`. Each `notMention`s full-escalation wording and "nothing was escalated", and each `mention`s partial reach.
- `reachCounts` is computed once per event in `compact.ts`, with wording unchanged (existing tests pass).
- `npm --prefix web test`, `npm --prefix web run build` and `npm --prefix web run test:texteval` pass. If the Sprint 2 quota is still open (until Mon 2026-11-23 midnight PT), run the new cases live with `texteval:quota` and record the result; otherwise say it was offline only.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-22: added by `/superbrainstorming` extend mode from P65's final review. Owner approved.
- 2026-11-22: done. Spec `docs/superpowers/specs/2026-11-22-p67-text-eval-partial-reach-design.md`, plan `docs/superpowers/plans/2026-11-22-p67-text-eval-partial-reach.md` (turbo, native execution). Changes: `compact.ts` gained `escalationReach(e) → { outcome, counts | null }`; `escalationOutcome` wraps it and `eventStatusWords` calls it once (wording byte-identical). `tools/texteval/src/cases.ts` forwards `escalationResult`/`escalationRecipients` and rejects unknown values or a non-object map. New cases d09 (digest, 1-of-2 Kitchen fire), d10 (mixed digest: that fire plus a fully escalated Hallway smoke alarm), a16 (Ask "Were my backup contacts told about the fire?"). The digest cases require "1 of 2" (only the picked line writes it; the first sentence always says "only some"), the Ask accepts "1 of 2"/"only some", and all forbid "nothing was escalated" (d09, a16 also forbid "escalated"). `data.test.ts` grades the ideal pick through the real renderers and checks that a "none" pick or a skip-the-partial-line pick fails. Results: `npm --prefix web test` 130 files, 1569 passed + 1 expected fail; `npm --prefix web run build` ok; `npm --prefix web run test:texteval` 69/69. Live on the quota project: nano ×2, gemini-3.5-flash-lite, gemini-3.8-flash on d09/d10/a16: 12/12 pass, judge faithful/complete 4-5/4-5, saved as `tools/texteval/results/2026-11-22-p67-partial-reach-logs.json`. Fresh final reviewer (opus): Critical none; Important (d10 couldn't detect a skipped partial line) fixed with a RED→GREEN test. Deferred minors: `ESCALATION_RESULTS` hand-copies `EscalationResult`; no forwarding test with `escalated` omitted.
- 2026-11-22: follow-up (owner: "go ahead with your recommendations"): both deferred minors fixed on master. `web/src/rules/model.ts` exports `ESCALATION_RESULTS` and derives `EscalationResult` from it; texteval's validator imports it instead of a hand copy. New tests: a case's recipients map decides partial reach without `escalated: true`, and every app-defined result validates. `npm --prefix web test` 1571 passed + 1 expected fail; build ok; `npm --prefix web run test:texteval` 71/71.
