# Generated assets

Every AI-generated asset in this project (Veo, Lyria, Gemini image or TTS, from any queue item) lives here, in one subfolder per item: `assets/generated/<item id>/`. Each subfolder has a `LICENSES.md` that lists every file as "Synthetic (generated)" with its model id, date and prompt name, plus the prompts (in the subfolder or in the generating tool). A tool that needs its own working copy somewhere else (for example the eval harness in `tools/harness/clips/`) keeps it, and the canonical copy still lands here.

Not included: tones and noise built with ffmpeg (siren, chime, smoke-alarm beep, room tone). They are not AI-generated.

This folder, as merged on `master`, together with every raw output the Pi generates, is uploaded to the owner's Google Drive every two hours by a timer on the Pi that pulls the repo first (`tools/drive-upload/`; never run on the laptop).
