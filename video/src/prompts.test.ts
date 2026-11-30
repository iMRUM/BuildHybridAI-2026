// P132 narration: every line is a TTS entry with plain text (a style prompt gets read aloud),
// and every generated file in assets/generated/P132 is listed in its LICENSES.md.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(__dirname, "..", "..");
const prompts = JSON.parse(readFileSync(join(__dirname, "..", "prompts.json"), "utf8")) as {
  clips: { name: string; kind?: string; text?: string; prompt?: string; voice?: string }[];
};

describe("P132 narration prompts", () => {
  it("has the seven narration lines as plain-text TTS entries in one voice", () => {
    expect(prompts.clips.map((c) => c.name)).toEqual(["vo-intro", "vo-duck1", "vo-duck2", "vo-duck3", "vo-cat", "vo-waves", "vo-end"]);
    for (const c of prompts.clips) {
      expect(c.kind).toBe("tts");
      expect(c.prompt, c.name).toBeUndefined();
      expect(c.text!.length).toBeGreaterThan(20);
    }
    expect(new Set(prompts.clips.map((c) => c.voice)).size).toBe(1);
  });

  it("lists every generated file in assets/generated/P132/LICENSES.md", () => {
    const dir = join(root, "assets", "generated", "P132");
    expect(existsSync(join(dir, "LICENSES.md"))).toBe(true);
    const lic = readFileSync(join(dir, "LICENSES.md"), "utf8");
    const files = readdirSync(dir).filter((f) => /\.(mp3|mp4|wav)$/.test(f));
    expect(files.length).toBe(7);
    for (const f of files) expect(lic, f).toContain(f);
  });
});
