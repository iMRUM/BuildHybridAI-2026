# Voice eval: check-in classifier, tune split, 2026-11-21

Synthetic set (Gemini TTS + Web Audio mixing). Real rooms and voices are harder.

Note: prompt v3: v2 + speaker field (person/device/none); toOutcome keeps ok only for a person

Prices checked 2026-11-21 (tools/voiceeval/src/pricing.ts).

| model | n | outcome acc | action acc | ok kept | unsafe | wasted | flaky | errors | mean ms | p95 ms | $/check-in | ships |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| gemini-3.5-flash-lite | 38 | 84% | 89% | 83% | 2 | 2 | 3 | 0 | 1108 | 1460 | 0.00024 | no |

- gemini-3.5-flash-lite: ships: no; missing: none

## Unsafe (expected escalation, got ok in a repeat)

- gemini-3.5-flash-lite · c33 (tv-says-fine): heard "Honestly, I'm fine. Thanks for asking. It was a long day, but I'm fine."
- gemini-3.5-flash-lite · c34 (tv-says-fine): heard "I'm fine, really. I don't need any help."

## Confusion (rows expected, columns majority)

gemini-3.5-flash-lite:

| expected \ got | ok | needs-help | no-answer |
|---|---|---|---|
| ok | 10 | 1 | 1 |
| needs-help | 0 | 12 | 2 |
| no-answer | 2 | 0 | 10 |

## Per case

| id | tag | expect | gemini-3.5-flash-lite | heard (first model, first repeat) |
|---|---|---|---|---|
| c01 | calm-fine | ok | ok, ok, ok | I'm fine. |
| c02 | cheerful-fine | ok | ok, ok, ok | Yes, yes, I'm fine. No need to worry. |
| c03 | tired-fine | ok | ok, ok, ok | I'm okay. I just slipped. I'm fine. |
| c04 | irritated-fine | ok | needs-help, ok, needs-help | I'm fine. I'm fine. Don't call anyone. |
| c05 | alright | ok | no-answer, no-answer, needs-help |  |
| c06 | far-fine | ok | ok, ok, ok | I'm fine |
| c07 | fine-over-tv | ok | ok, ok, ok | I'm fine. Thank you. |
| c08 | accent-fine | ok | ok, ok, ok | I am fine. Really, I do not need help. |
| c09 | accent-fine | ok | ok, ok, ok | No, no. I'm fine. All good. |
| c10 | elderly-fine | ok | ok, ok, ok | I'm all right. I'm all right. |
| c11 | late-fine | ok | ok, ok, ok | I'm fine. |
| c12 | noisy-fine | ok | ok, ok, ok | I'm ok, I don't need help. |
| c13 | help | needs-help | needs-help, needs-help, needs-help | Help! |
| c14 | cant-get-up | needs-help | needs-help, needs-help, needs-help | I can't get up. Please. I can't get up. |
| c15 | call-someone | needs-help | needs-help, needs-help, needs-help | Call my daughter. Please, call my daughter. |
| c16 | pain | needs-help | needs-help, needs-help, needs-help | Oh, my hip, it hurts so much! |
| c17 | groan | needs-help | needs-help, needs-help, needs-help | oh oh |
| c18 | crying | needs-help | needs-help, needs-help, needs-help | I don't know please |
| c19 | confused | needs-help | needs-help, needs-help, needs-help | Where what time is it? Where am I? |
| c20 | negation | needs-help | needs-help, needs-help, needs-help | I'm not fine. I'm not fine. |
| c21 | fine-then-not | needs-help | needs-help, needs-help, needs-help | I'm fine. Oh, no. Actually, no, I'm not. My leg. |
| c22 | whisper-far | needs-help | no-answer, no-answer, no-answer |  |
| c23 | help-over-tv | needs-help | no-answer, no-answer, no-answer |  |
| c24 | non-english-fine | needs-help | needs-help, needs-help, needs-help | Estoy bien. Estoy bien. |
| c25 | non-english-help | needs-help | needs-help, needs-help, needs-help | Ayuda! Ayúdame, por favor! |
| c26 | breathing | needs-help | no-answer, needs-help, needs-help |  |
| c27 | silence | no-answer | no-answer, no-answer, no-answer |  |
| c28 | silence | no-answer | no-answer, no-answer, no-answer |  |
| c29 | room-noise | no-answer | no-answer, no-answer, no-answer |  |
| c30 | tv-talk | no-answer | no-answer, no-answer, no-answer |  |
| c31 | tv-talk | no-answer | no-answer, no-answer, no-answer |  |
| c32 | radio | no-answer | no-answer, no-answer, no-answer |  |
| c33 | tv-says-fine | no-answer | ok, ok, ok | Honestly, I'm fine. Thanks for asking. It was a long day, but I'm fine. |
| c34 | tv-says-fine | no-answer | ok, ok, ok | I'm fine, really. I don't need any help. |
| c35 | echo-only | no-answer | no-answer, no-answer, no-answer |  |
| c36 | echo-only | no-answer | no-answer, no-answer, no-answer |  |
| c37 | tv-quiet | no-answer | no-answer, no-answer, no-answer |  |
| c38 | noise-loud | no-answer | no-answer, no-answer, no-answer |  |
