# Text assistants (`web/src/inference/text`)

Text-only uses of Firebase AI Logic in `PREFER_ON_DEVICE` mode (spec §10.3). Frames never come here (§5.3).

- `createTextAssistant` / `defaultTextAssistant`: one call per question. Nano when available, else the cloud model from Remote Config; `?nano=off` forces the cloud. The answer's `source` comes from the SDK's `inferenceSource`. `ask(prompt, { json })` adds Nano's response constraint and the cloud response schema.
- **Away digest and Ask-your-home (P36):** `compactLog`, `digestPrompt`, `askPrompt`.
- **Plain-English rule writer (P37):** `ruleWriterPrompt`, `RULE_DRAFT_JSON_SCHEMA`, `ruleDraftCloudSchema`. The model returns room names, never source ids. `web/src/ui/hub/rules/writeRule.ts` checks the reply and repairs small problems with a note shown to the user: unknown actions are dropped, the cooldown is clamped, a missing push before escalate is added, and naming every room means the whole home. It maps rooms to cameras or mics. A reply with `understood: false`, no sentence or no look/listen value is rejected with a clear message. "Bark if…" style requests come from the owner's own words, because Nano often misses them. The New rule form shows the draft for review; nothing is saved without Save.
