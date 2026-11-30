import { describe, expect, it } from "vitest";
import { loadScript, validateScript, type Beat } from "./script";

describe("script", () => {
  it("the committed script is valid", () => {
    expect(validateScript(loadScript())).toEqual([]);
  });

  it("beats run story, intro, fire, cat, fall, hybrid, end (fire before cat)", () => {
    expect(loadScript().map((b) => b.id)).toEqual(["story", "intro", "fire", "cat", "fall", "hybrid", "end"]);
  });

  it("ends by 175 s", () => {
    const beats = loadScript();
    expect(beats[beats.length - 1].targetSec[1]).toBeLessThanOrEqual(175);
  });

  it("flags an email address in narration", () => {
    const beats: Beat[] = loadScript().map((b) => (b.id === "intro" ? { ...b, narration: "Write to me at x@y.z" } : b));
    expect(validateScript(beats).join(" ")).toMatch(/intro.*email/);
  });

  it("flags a redacted word in narration", () => {
    const beats: Beat[] = loadScript().map((b) => (b.id === "cat" ? { ...b, narration: "Hello Zebulon" } : b));
    expect(validateScript(beats, ["zebulon"]).join(" ")).toMatch(/cat.*zebulon/i);
  });

  it("flags beats that overlap or end past 175 s", () => {
    const beats = loadScript();
    const bad = beats.map((b, i) => (i === beats.length - 1 ? { ...b, targetSec: [b.targetSec[0], 190] as [number, number] } : b));
    expect(validateScript(bad).join(" ")).toMatch(/175/);
  });
});
