# P94: On-device requests say English (short design)

## Why
On the guest demo hub Chrome logs "No output language was specified in a LanguageModel API request". A judge with Nano may see it in the console. The UI and all submission materials are English, so the output language is `en` (owner, 2026-11-29).

## What we found
- Firebase AI Logic (13.4.0) already fills `createOptions.expectedOutputs` with `[{ type: "text", languages: ["en"] }]` when it is missing, and passes `createOptions` to both `LanguageModel.availability()` and `LanguageModel.create()`. So the SDK paths (vision router, scene runner, digest/Ask, rule writer in `web/src/inference/text/assistant.ts`) already send English outputs.
- The warning comes from our own direct calls, which pass no `expectedOutputs`:
  - `web/src/inference/router/deviceModel.ts`: `nanoAvailability()` (`availability(OPTIONS)`) and `downloadNano()` (`create({...OPTIONS, monitor})`).
  - `web/src/ui/hub/nanoProbe.ts`: `availability()` with no options.

## Approaches
1. **One shared options module (picked).** Export `NANO_TEXT_OPTIONS` and `NANO_VISION_OPTIONS` from `web/src/inference/nanoOptions.ts`, each with `expectedInputs` (text tagged `languages: ["en"]`) and `expectedOutputs: [{ type: "text", languages: ["en"] }]`. Use them in the direct calls and in every `onDeviceParams.createOptions`, so the language is set once and explicitly, not by an SDK default that could change.
2. Patch only the three direct calls. Smallest diff, but leaves the SDK paths relying on an implicit default.
3. Wrap `globalThis.LanguageModel` to inject the language. Catches everything, but hidden and fragile.

## Design
- New `nanoOptions.ts` with the two constants (vision: text + image inputs; text: text inputs; both English text output).
- `deviceModel.ts`: `OPTIONS` and both runners' `createOptions` use the vision constant.
- `assistant.ts`: `createOptions` uses the text constant.
- `nanoProbe.ts`: `availability(NANO_VISION_OPTIONS)` (the hub's Nano check is about vision).
- Tests: `nanoAvailability`, `downloadNano` and `probeNano` pass options whose `expectedOutputs` say `en` (fake `LanguageModel`); the constants themselves say `en`; the assistant builds models whose `createOptions.expectedOutputs` say `en`.
- Hosted check: deploy hosting from master after merge, open a fresh guest demo in a Chrome with Nano, confirm no warning; if no Nano Chrome is available, say so in the Log.

## Non-goals
Prompt wording, other languages, cloud requests (the warning is LanguageModel-only).

## Process lines
- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute <spec path>` in place of `superpowers:writing-plans`.
- When reaching `superpowers:finishing-a-development-branch`, run `/pick done P94` first.
