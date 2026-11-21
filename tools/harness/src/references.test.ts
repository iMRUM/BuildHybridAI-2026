import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { Schema } from "firebase/ai";
import type { ModelCall } from "../../../web/src/inference/cloud/verifier";
import { microwaveBeeps, REFERENCE_PREFIX, withReferences, type Reference } from "./references";

const refs: Reference[] = [
  { label: "a person shouting for help (call-for-help)", part: { inlineData: { mimeType: "audio/wav", data: "HELP" } } },
  { label: "a microwave timer beeping (NOT a smoke alarm)", part: { inlineData: { mimeType: "audio/wav", data: "BEEP" } } },
];
const args = (mimeType: string) => ({
  model: "m",
  prompt: "Decide the rules.",
  parts: [{ inlineData: { mimeType, data: "CLIP" } }],
  schema: Schema.object({ properties: {} }),
  timeoutMs: 1000,
});

describe("withReferences", () => {
  it("puts the reference sounds before an audio clip and explains them", async () => {
    const call = vi.fn<ModelCall>(async () => ({ text: "{}", usage: null }));
    await withReferences(call, refs)(args("audio/wav"));
    const sent = call.mock.calls[0][0];
    expect(sent.parts.map((p) => p.inlineData.data)).toEqual(["HELP", "BEEP", "CLIP"]);
    expect(sent.prompt.startsWith(REFERENCE_PREFIX)).toBe(true);
    expect(sent.prompt).toContain("1) a person shouting for help (call-for-help)");
    expect(sent.prompt).toContain("The LAST audio is the clip to judge.");
    expect(sent.prompt).toContain("Decide the rules.");
  });

  it("passes visual calls through unchanged", async () => {
    const call = vi.fn<ModelCall>(async () => ({ text: "{}", usage: null }));
    const a = args("image/jpeg");
    await withReferences(call, refs)(a);
    expect(call.mock.calls[0][0]).toEqual(a);
  });
});

describe("microwaveBeeps", () => {
  it("is 16 kHz mono: three short beeps, then silence, under 2 s", () => {
    const s = microwaveBeeps();
    expect(s.length).toBeLessThanOrEqual(2 * 16000);
    const loud = (from: number, to: number) => Math.max(...Array.from(s.subarray(from * 16, to * 16), Math.abs));
    expect(loud(0, 150)).toBeGreaterThan(0.2); // beep 1
    expect(loud(160, 290)).toBe(0); // gap
    expect(loud(300, 450)).toBeGreaterThan(0.2); // beep 2
  });
});

describe("reference sounds stay out of the eval set", () => {
  it("no manifest clip is a reference file", () => {
    const manifest = readFileSync(new URL("../clips/manifest.json", import.meta.url), "utf8");
    expect(manifest).not.toContain("clips/reference/");
  });
});
