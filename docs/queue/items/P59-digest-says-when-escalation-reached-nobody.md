# P59 — Digest says when escalation reached nobody

Status lives in the index (`../README.md`), not here.

## Why

P52 records `escalationResult` on events, and the alert detail now says "Couldn't reach Dana" when no backup phone had alerts on. The away digest and Ask-your-home still read only `escalatedAt`: `compact.ts` writes "escalated to backup contacts" and counts the event as escalated, so the digest can tell the owner help was sent when it wasn't.

## Sources

- `web/src/inference/text/compact.ts` (around lines 25 and 75: `if (e.escalatedAt) ...`)
- `web/src/rules/model.ts` (`EscalationResult`, `EventDoc.escalationResult`)
- `docs/queue/items/P52-say-when-escalation-reached-nobody.md` Log
- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §5.4

## Decided

- `no-devices` and `failed` are not "escalated": they read as "couldn't reach backup contacts".
- Events without `escalationResult` (before P52) keep today's wording.
- Owner approved queueing this (2026-11-22).

## Open question

Should the digest count unreached escalations separately ("1 alert couldn't reach your backup contact"), or only fix the per-event line?

## Done when

- `compact.ts` never says "escalated to backup contacts" for `no-devices` or `failed`, and does not count them as escalated; tested.
- `cd web && npm test` and `npm run build` pass; the P48 text eval (`npm --prefix web run test:texteval`) still passes.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-22: added by `/superbrainstorming` extend mode from P52's final review. Owner approved queueing it.
- 2026-11-22: note from P56 (merged): the digest and Ask now print `eventStatusWords` (compact.ts) and `LogHeader` counts verbatim (`web/src/inference/text/pick.ts` `lineSentence`/`renderDigest`), so fixing the status words and the escalated count in `compact.ts` fixes what the owner reads; no prompt change needed. Re-measure with `tools/texteval` only if the quota is still open.
