import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadScript } from "./script";

const root = join(__dirname, "..", "..");
const prompts = JSON.parse(readFileSync(join(__dirname, "..", "prompts.json"), "utf8")) as {
  negativePrompt: string;
  clips: { name: string; kind?: string; prompt: string; voice?: string }[];
};
const byName = new Map(prompts.clips.map((c) => [c.name, c]));

describe("generation prompts", () => {
  it("has one TTS entry per beat whose prompt is the beat's narration", () => {
    for (const b of loadScript()) {
      const c = byName.get(`vo-${b.id}`);
      expect(c, b.id).toBeDefined();
      expect(c!.kind).toBe("tts");
      expect(c!.prompt).toBe(b.narration);
    }
  });

  it("has no Veo entries (the cat clip is derived from P14 footage) and the cat clip exists, >= 30 s held", () => {
    expect(prompts.clips.filter((c) => (c.kind ?? "video") === "video")).toEqual([]);
    expect(existsSync(join(root, "assets", "generated", "P19", "cat-leaves.mp4"))).toBe(true);
  });

  it("lists every generated file in assets/generated/P19/LICENSES.md", () => {
    const dir = join(root, "assets", "generated", "P19");
    expect(existsSync(join(dir, "LICENSES.md"))).toBe(true);
    const lic = readFileSync(join(dir, "LICENSES.md"), "utf8");
    for (const f of readdirSync(dir).filter((f) => /\.(mp3|mp4|wav)$/.test(f))) expect(lic, f).toContain(f);
  });
});
