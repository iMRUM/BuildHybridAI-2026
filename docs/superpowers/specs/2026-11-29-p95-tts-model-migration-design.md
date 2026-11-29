# P95: spoken alerts back on a live TTS model (design)

Item: `docs/queue/items/P95-guest-hub-spoken-alerts-fail-tts-403.md`. Size: a small change.

- When reaching `superpowers:finishing-a-development-branch`, run `/pick done P95` first.
- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute docs/superpowers/specs/2026-11-29-p95-tts-model-migration-design.md` in place of `superpowers:writing-plans`.

## Why

Critical alerts are not read aloud on the hosted app, and every attempt puts a red 403 in the console that a judge may see. Judge-facing; lands before P38 and P19.

## Root cause (verified 2026-11-29)

- Reproduced on https://hearthguard-2026.web.app as a guest (Playwright, rules editor "Preview phrase"): `POST .../models/gemini-3.1-flash-tts-preview:generateContent` returns 403 with the body `"To access this model, you must enforce Firebase App Check."` (`PERMISSION_DENIED`).
- From the same page, with the same standard App Check token, `gemini-3.8-flash-lite-tts` and `gemini-3.8-flash-tts` each returned 200 with `audio/wav`. App Check and P87's replay setting are not the cause.
- Firebase docs (`firebase.google.com/docs/ai-logic/generate-speech`): `gemini-3.1-flash-tts-preview` shut down on 2026-11-17. The 403 message is misleading.

## Goals

- Spoken alerts and the `speak` action work again on the hosted app, with no 403 in the console.
- The spoken text is exactly the alert text (no style instruction read aloud).

Non-goals: new voices, streaming TTS, changing when alerts are read aloud, App Check settings.
Anti-goal: anything that brings back a red console error on the judge path.

## Approaches

1. **`gemini-3.8-flash-lite-tts`: picked by the owner.** Google's recommended replacement for the 3.1 preview. Cheapest and fastest ($0.50 in / $6.00 audio out per 1M tokens through 2026-12-31), made for short read-aloud phrases.
2. `gemini-3.8-flash-tts`: better voice quality, costs more ($9.00 audio out). Little gain for one-sentence alerts.
3. Only make spoken alerts fail quietly: rejected. Chrome logs "Failed to load resource" itself, so a 403 can't be kept out of the console.

## Design

In `web/src/voice/tts.ts`:
- `TTS_MODEL = "gemini-3.8-flash-lite-tts"`.
- The 3.8 models read text as a verbatim transcript. Send the alert text alone, with the style in the part's `speechMetadata.style` (the installed `firebase/ai` `TextPart` has it). `TTS_STYLE` becomes a style description ("clear and firm"), no longer a text prefix.
- Unary 3.8 replies are a complete WAV file (`audio/wav`). Use the bytes as they are when the part's MIME type is WAV (or the bytes start with `RIFF`). Wrap them with `pcmToWav` only for a raw `audio/l16` reply.
- The phrase cache key already hashes `model|voice|style|text`, so the old model's cached clips are not reused. No change in `cache.ts`.

Also:
- `web/src/inference/cost/prices.ts`: add the `gemini-3.8-flash-lite-tts` price (0.5 in, 6.0 out per 1M). Keep the old row only if something still reads it.
- Update the model name in `README.md`, `web/src/voice/README.md` and `docs/evidence/cost.md` (TTS price line and per-call cost). Historical specs, plans and eval results stay as they are.
- Tests in `web/src/voice/tts.test.ts`: the request carries the text without the prefix and with `speechMetadata.style`; a WAV reply passes through unchanged; a raw PCM reply is still wrapped.

## Verify and land

- `npm --prefix web test` and `npm --prefix web run build` pass (the worktree needs its own `npm ci` in `web/`; never symlink `node_modules`).
- Land on master, deploy hosting from master (per the owner's rule), check the live bundle names `gemini-3.8-flash-lite-tts`.
- Live check on the hosted guest demo: rules editor "Preview phrase" plays, and the TTS request returns 200 with no 403 in the console. A real critical-alert read-aloud needs Nano (the owner's Chrome). Use the alerts view's **Read aloud** or the owner's Nano Chrome for the critical-alert check, and record which in the Log.

## Left to the builder

The exact test structure; whether the old price row is still needed (grep first).
