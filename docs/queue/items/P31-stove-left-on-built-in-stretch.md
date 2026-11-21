# P31 — Stove-left-on built-in (stretch)

Status lives in the index (`../README.md`), not here.

## Why

More breadth for the judges, and a common real hazard: a hob left on in an empty kitchen. This was split out of P16 on 2026-11-19, because it is a different kind of work from P16's audio rules.

## Sources

- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §5.2 (the optional stove-left-on rule, "built-in custom-style") and §5.3 (on-device check)
- `docs/queue/items/P16-extra-built-in-rules-stretch.md`, Log 2026-11-19
- `web/src/rules/builtins.ts` (`FIRE_DETECT`, and the unattended condition as the pattern)

## Decided

- Owner, 2026-11-19: build it only if time remains before submission. Drop it on 2026-11-27 if it is not done.
- It is a visual rule with a presence and duration condition (stove on, nobody seen in the kitchen for N minutes), like unattended fire.

## Open question

How does Nano tell "stove on" (a flame, a glowing element, a steaming pan) from a stove that is off? An induction hob shows little. How is the on-device half tested, given that the cloud harness only scores the cloud check?

## Done when

- The rule's on-device and cloud checks are scored on labelled footage (owner-filmed or CC0), with results logged.
- It runs as a built-in in the hub and fires on a staged "stove on, kitchen empty" clip.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

### 2026-11-20: harness scoring (plan Task 5)

Spec `docs/superpowers/specs/2026-11-20-p31-stove-left-on-design.md`, plan `docs/superpowers/plans/2026-11-20-p31-stove-left-on.md`. Clips: CC0/PD only (`tools/harness/clips/LICENSES.md`); the owner's induction footage had not arrived.

**On-device (Nano), device prompt v2, every visual built-in, as in the hub.**

Draft 1 detect text, 2 repeats (14:34Z):

| rule | TP | FP | FN | TN | precision | recall | errors |
|---|---|---|---|---|---|---|---|
| unattended-fire | 12 | 4 | 2 | 10 | 75% | 86% | 0 |
| stove-left-on | 10 | 12 | 0 | 8 | 45% | 100% | 0 |
| presence (frames) | 2 | 3 | 0 | 123 | 40% | 100% | 0 |

Fire-on-stove+ 6 of 10. Empty-kitchen frames with a person: 0 of 54. Nano said yes at 0.90 to 0.98 to a visible cold stove (red-kettle, cooktop-off, gas-off clips).

Round 1, draft 2 ("say yes only if you can see …; just seeing a stove is not enough"), 1 repeat (14:44Z): stove 4/3/0/7, P 57%, R 100%, 1 error (pans-bubbling left unanswered). FPs: red kettle, warm under-cabinet lights over a cold range, a panning gas-off clip.

Round 2, draft 3 (adds "room lights, under-cabinet lights, reflections on metal, or a red or orange object are not a glow"), 2 repeats (14:49Z), **final device numbers**:

| rule | TP | FP | FN | TN | precision | recall | errors | p50 / p95 |
|---|---|---|---|---|---|---|---|---|
| unattended-fire | 12 | 4 | 2 | 10 | 75% | 86% | 0 | 5.1 s |
| stove-left-on | 9 | 7 | 0 | 13 | 56% | 100% | 1 | 4.2 s / 7.7 s |
| presence (frames) | 2 | 5 | 0 | 121 | | | | |

Fire-on-stove+ 4 of 10 (gas flame, glowing ring). Empty-kitchen frames with a person: 1 of 54 (1.9%), under the 2% bar, so `unattendedForSec` stays 600. Remaining stove FPs: lit under-cabinet lights over a cold range (2/2), a panning gas-off clip (2/2), single frames of three others.

**Cloud**, gemini-3.5-flash-lite, cloud prompt v2, `stove-left-on` only, draft 3, 2 repeats (15:00Z), 30 calls, $0.0248 (P06 total $0.3747 of $1.50):

| rule | TP | FP | FN | TN | precision | recall | errors | p50 / p95 |
|---|---|---|---|---|---|---|---|---|
| stove-left-on | 10 | 0 | 0 | 20 | 100% | 100% | 0 | 1.8 s / 2.6 s |

No v5 cloud prompt was needed.

**Decision:** the on-device half missed the 0.8 precision bar after the two allowed rounds, so the rule ships `enabled: false` with the draft 3 text (commit 15466cc), like glass-breaking. Because every device match is confirmed in the cloud (100% precision here), enabling it would cost cloud calls on cold stoves, not false alerts. The owner decides whether to turn it on.
