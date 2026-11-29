// Writes video/prompts.json (tools/clipgen format) from script.json: one TTS entry per beat, (narration only).
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadScript } from "./script";

const NEGATIVE =
  "text, captions, subtitles, on-screen display, HUD, recording indicator, timestamp, viewfinder overlay, logos, brand names, badges, patches, printed labels, watermark, signage, screens, television, phone, children, blood, injury, gore";

// The cat clip is not generated: assets/generated/P19/cat-leaves.mp4 is P14's gen-cat-counter-c.mp4 with a 30 s hold
// (the Sprint 3 quota project was deleted on 2026-11-29, so no Veo).
const clips = loadScript().map((b) => ({ name: `vo-${b.id}`, kind: "tts", voice: "Kore", prompt: b.narration }));
writeFileSync(join(__dirname, "..", "prompts.json"), JSON.stringify({ negativePrompt: NEGATIVE, clips }, null, 2) + "\n");
