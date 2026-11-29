# P94 — On-device requests say English

Status lives in the index (`../README.md`), not here.

## Why

On the guest demo hub Chrome warns "No output language was specified in a LanguageModel API request. An output language should be specified to ensure optimal output quality and properly attest to output safety. Please specify a supported output language code: [de, en, es, fr, ja]". No code in `web/src` sets an output language (`outputLanguage` / `expectedOutputs` appear nowhere). A judge whose Chrome runs Nano may open the console and see it.

## Sources

- `docs/queue/items/P81-guest-hub-skips-phone-pairing-servers.md` (Log, 2026-11-29 hosted check)
- `docs/queue/knowledge-log.md` (P81 entry)
- `web/src/inference/text/`, `web/src/inference/router/` (the on-device calls)

## Decided

Owner approved adding it (2026-11-29). The output language is `en` (the UI and all submission materials are English). Judge-facing; do before P38 and P19.

## Open question

Where does Firebase AI Logic's hybrid (on-device) mode take the output language (`onDeviceParams.createOptions` `expectedOutputs`, prompt options), and do all on-device calls (vision router, digest/Ask, rule writer) go through one place where it can be set once?

## Done when

- Every on-device LanguageModel request sets the output language to `en`, and a test covers it.
- A fresh guest demo on the hosted site shows no "No output language was specified" warning (checked in a Chrome with Nano; without one, say so in the Log).

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-29: added from P81's hosted check, owner approved.
- 2026-11-29: done. Premise partly wrong: Firebase AI Logic (`@firebase/ai` 3.1.0, `firebase` 13.4.0) already defaults `createOptions.expectedOutputs` to English text, so the SDK paths were fine. The warning came from three direct `LanguageModel` calls with no output language: `nanoAvailability()` and `downloadNano()` in `web/src/inference/router/deviceModel.ts`, and `probeNano()` in `web/src/ui/hub/nanoProbe.ts`. New `web/src/inference/nanoOptions.ts` holds frozen `NANO_VISION_OPTIONS` / `NANO_TEXT_OPTIONS` (English text in, `expectedOutputs: [{ type: "text", languages: ["en"] }]`). The three direct calls and every `onDeviceParams.createOptions` (two vision runners, the text assistant) use them. The hub probe now asks with the vision options, the same question the router asks. Tests: `nanoOptions.test.ts`, `nanoProbe.test.ts`, `deviceModel.runners.test.ts` (new), `deviceModel.test.ts` and `assistant.test.ts` (updated). `cd web && npm test`: 175 files, 2298 passed + 1 expected fail; `npx tsc --noEmit` clean. Final whole-branch review (fresh Opus reviewer): ready to merge, no Critical/Important. Deferred minors: the hub probe can show "unavailable" on a Chrome with text-only Nano (matches the router); the shallow copies share frozen nested arrays (safe with today's SDK); the frozen test does not check the arrays themselves. Spec `docs/superpowers/specs/2026-11-29-p94-on-device-english-design.md`, plan `docs/superpowers/plans/2026-11-29-p94-on-device-english.md`. Hosted check comes after the merge (deploy from master).
- 2026-11-29: hosted check. Merged to master `06eda7f`, deployed Hosting only. The live bundle `assets/index-DrdCzm-E.js` matched `web/dist`. In a cleared (signed-out) Playwright Chromium profile, Try the demo → Start with 4 cameras → `/hub`: 0 errors, one warning, "Unable to create a text session because the service is not running" (no Nano in that Chromium). No "No output language was specified" warning; the same flow logged it in earlier runs, as late as 14:06 today. In the owner's Chrome 158 with Nano, `LanguageModel.availability()` with the new vision options returns "available", but the extension's console reader does not capture Chrome's own LanguageModel warnings (a control `create()` without a language logged nothing it could see), so the Nano-Chrome console was not checked directly. *Done when* met.
- 2026-11-29: Nano Chrome check (owner's Chrome 158, Gemini Nano ready). Restarted the guest demo, started 4 cameras, asked Ask a question. Hub: 6 on-device checks, the fire alert was cloud-confirmed, and Ask answered. The owner read the DevTools console: no "No output language was specified" warning. Seen there and out of scope: `gemini-3.1-flash-tts-preview` `generateContent` returns 403 on the guest hub, so spoken alerts fail (new work).
