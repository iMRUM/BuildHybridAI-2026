# P98: clipgen and voiceeval TTS on gemini-3.8-flash-lite-tts (short design)

Item: `docs/queue/items/P98-clipgen-and-voiceeval-tts-on-gemini-3-8.md`. Small change.

## Why

`gemini-3.1-flash-tts-preview` shut down on 2026-11-17 (P95). The app moved to `gemini-3.8-flash-lite-tts`; the offline tools did not, so a clip-generation or voice-eval TTS run fails. Not judge-facing.

## What exists today

- `tools/clipgen/generate.py` defaults `TTS_MODEL` to the retired model. `tts_body` sends the whole prompt as text, and every TTS prompt in `prompts.json` carries its style inline before the first `": "` ("Shout loudly, frightened and desperate: Help! ..."), which 3.8 would now speak aloud. `generate_tts` treats the reply as raw PCM. `apply_review.py` names the old model in `MODELS["tts"]`. The tool calls Vertex REST on `fb-ailogic26vrt-3323`, which is deleted.
- `tools/voiceeval` already uses the new model (it imports `TTS_MODEL` from `web/src/voice/tts.ts`), but `evalSynth` prepends the style to the text and always wraps the reply in a WAV header, and `pricing.ts` has no 3.8 row (cost lookup throws). `guard.ts` allows calls only on the Sprint 2 quota env, which ended 2026-11-22.

## Approaches (for the live check)

1. **Opt-in billed run on `hearthguard-2026`: picked by the owner.** Each tool gets an explicit billed opt-in, and guards stay strict by default. One short phrase per tool, under a cent in total.
2. Code only, no live call: no spend, but nothing proven against the real API.
3. A hand-sent curl with the tools' request bodies: no guard changes, but it does not exercise the tools.

## Design

**Both tools**: the style goes in the part's speech metadata and the text is spoken verbatim. A WAV reply passes through; raw PCM is still wrapped (or decoded as s16le). Price $0.50 in / $6.00 audio out per 1M (Standard, through 2026-12-31).

**clipgen**
- `TTS_MODEL` defaults to `gemini-3.8-flash-lite-tts`; `apply_review.py` `MODELS["tts"]` the same (and its test).
- `tts_body` splits the prompt at the first `": "`: style before it goes in the part's `speechMetadata.style`, text after it is the part's text. A prompt without `": "` sends text only. `prompts.json` is unchanged, so the recorded prompts in LICENSES stay true.
- `generate_tts`: bytes starting with `RIFF` go to ffmpeg as WAV; otherwise the existing s16le path.
- Billed opt-in: a project other than the quota default (`CLIPGEN_PROJECT`) is refused without `--i-know-its-billed`, in addition to the existing post-deadline refusal.

**voiceeval**
- `evalSynth` sends `[{ text, speechMetadata: { style } }]` (as `createFirebaseSynth` does) and uses `isWav` before `pcmToWav`.
- `pricing.ts`: add the `gemini-3.8-flash-lite-tts` row (0.5 text in, 6.0 out); drop the 3.1 row; update the source comment and `PRICES_CHECKED`.
- `guard.ts`: keep the quota rule; also allow the `hearthguard-2026` env only with an explicit billed opt-in (for example `?billed=1` on the page), with the existing spend cap. A way to run the voice comparison on one voice and one phrase, for the check.

**Live check**: one short phrase through each tool on `hearthguard-2026`, each output plays (ffprobe shows audio of a plausible duration; the owner can listen). Outputs land in `assets/generated/P98/` with `LICENSES.md` ("Synthetic (generated)", model, date, prompt).

## Done when

- `grep -rn "flash-tts-preview" tools/` finds only history (results, LICENSES, manifest, README history notes).
- One real TTS call through each tool returns audio that plays; `tools/clipgen` Python tests and `tools/voiceeval` tests pass.

## Non-goals

No re-run of the 2026-11-21 voice comparison: its results stay as history (Kore stays). No change to the app.

## Left to the builder

- Whether Vertex on `hearthguard-2026` serves the model in `us-central1` or needs `global`; which gcloud account holds `hearthguard-2026` (the owner may need to sign in with `!`).
- REST field casing (`speechMetadata` in JSON); confirm from the live reply.

## Session rules

- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- When reaching `superpowers:finishing-a-development-branch`, run `/pick done P98` first.
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute <spec path>` in place of `superpowers:writing-plans`.
