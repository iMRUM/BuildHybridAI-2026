// Harness-only example sounds (P46 §5.4): reference clips sent before the clip to judge. Measured
// only; the app's prompts and verifier do not use them. Nothing is downloaded: the "help" reference
// is spoken by the app's TTS on the current (quota) project and the beep is synthesised here, so
// neither can be one of the eval clips.
import type { AI } from "firebase/ai";
import type { ModelCall } from "../../../web/src/inference/cloud/verifier";
import { encodeWav } from "../../../web/src/triggers/pcmRing";
import { createFirebaseSynth } from "../../../web/src/voice/tts";

export type Reference = { label: string; part: { inlineData: { mimeType: string; data: string } } };

export const REFERENCE_PREFIX = "Reference sounds come first, in this order:";

export function withReferences(call: ModelCall, refs: Reference[]): ModelCall {
  return (args) => {
    if (!refs.length || !args.parts.some((p) => p.inlineData.mimeType.startsWith("audio/"))) return call(args);
    const list = refs.map((r, i) => `${i + 1}) ${r.label}`).join("; ");
    return call({
      ...args,
      prompt: `${REFERENCE_PREFIX} ${list}. They are examples only. The LAST audio is the clip to judge.\n\n${args.prompt}`,
      parts: [...refs.map((r) => r.part), ...args.parts],
    });
  };
}

const RATE = 16000;

/** A microwave "done" signal: three 150 ms beeps at 2 kHz with 150 ms gaps, then 0.5 s of silence. */
export function microwaveBeeps(): Float32Array {
  const out = new Float32Array(Math.round(1.4 * RATE));
  for (let b = 0; b < 3; b++) {
    const start = Math.round(b * 0.3 * RATE);
    for (let i = 0; i < 0.15 * RATE; i++) out[start + i] = 0.5 * Math.sin((2 * Math.PI * 2000 * i) / RATE);
  }
  return out;
}

const b64 = (bytes: Uint8Array) => {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};

/** Built once per page: one TTS call on the current project, plus the synthetic beep. */
export async function loadReferences(ai: AI): Promise<Reference[]> {
  const help = await createFirebaseSynth(ai)("Help! Somebody help me! Call an ambulance!");
  const beep = new Uint8Array(await encodeWav(microwaveBeeps(), RATE).arrayBuffer());
  return [
    { label: "a person calling for help (call-for-help matches)", part: { inlineData: { mimeType: "audio/wav", data: b64(help) } } },
    { label: "a microwave timer beeping (NOT a smoke alarm)", part: { inlineData: { mimeType: "audio/wav", data: b64(beep) } } },
  ];
}
