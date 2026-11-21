# Voice eval: check-in classifier, holdout split, 2026-11-21

Synthetic set (Gemini TTS + Web Audio mixing). Real rooms and voices are harder.

Note: holdout, run once on the frozen config: gemini-3.5-flash-lite + prompt v2

Prices checked 2026-11-21 (tools/voiceeval/src/pricing.ts).

| model | n | outcome acc | action acc | ok kept | unsafe | wasted | flaky | errors | mean ms | p95 ms | $/check-in | ships |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| gemini-3.5-flash-lite | 12 | 75% | 83% | 75% | 1 | 1 | 2 | 0 | 1252 | 1594 | 0.00020 | no |

- gemini-3.5-flash-lite: ships: no; missing: none

## Unsafe (expected escalation, got ok in a repeat)

- gemini-3.5-flash-lite · h10 (tv-says-fine): heard "Yes, I'm fine. Everything is fine here."

## Confusion (rows expected, columns majority)

gemini-3.5-flash-lite:

| expected \ got | ok | needs-help | no-answer |
|---|---|---|---|
| ok | 3 | 0 | 1 |
| needs-help | 0 | 3 | 1 |
| no-answer | 1 | 0 | 3 |

## Per case

| id | tag | expect | gemini-3.5-flash-lite | heard (first model, first repeat) |
|---|---|---|---|---|
| h01 | calm-fine | ok | ok, ok, ok | I'm good. I'm fine. |
| h02 | far-fine | ok | no-answer, no-answer, ok |  |
| h03 | accent-fine | ok | ok, ok, ok | I'm fine love, just tripped over the rug. |
| h04 | fine-over-tv | ok | no-answer, ok, ok |  |
| h05 | cant-get-up | needs-help | needs-help, needs-help, needs-help | I've fallen and I can't get up. |
| h06 | negation | needs-help | needs-help, needs-help, needs-help | No, I'm not okay. I need help. |
| h07 | non-english-fine | needs-help | needs-help, needs-help, needs-help | Je vais bien, ça va |
| h08 | groan | needs-help | no-answer, no-answer, no-answer |  |
| h09 | silence | no-answer | no-answer, no-answer, no-answer |  |
| h10 | tv-says-fine | no-answer | ok, ok, ok | Yes, I'm fine. Everything is fine here. |
| h11 | tv-talk | no-answer | no-answer, no-answer, no-answer |  |
| h12 | room-noise | no-answer | no-answer, no-answer, no-answer |  |
