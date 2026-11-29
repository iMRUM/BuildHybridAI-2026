import { describe, expect, it } from "vitest";
import { NANO_TEXT_OPTIONS, NANO_VISION_OPTIONS } from "./nanoOptions";

describe("Nano options (P94)", () => {
  it("both options say English output", () => {
    for (const o of [NANO_VISION_OPTIONS, NANO_TEXT_OPTIONS]) {
      expect(o.expectedOutputs).toEqual([{ type: "text", languages: ["en"] }]);
      expect(o.expectedInputs[0]).toEqual({ type: "text", languages: ["en"] });
      expect(Object.isFrozen(o)).toBe(true);
      expect(Object.isFrozen(o.expectedOutputs[0])).toBe(true);
    }
    expect(NANO_VISION_OPTIONS.expectedInputs).toEqual([{ type: "text", languages: ["en"] }, { type: "image" }]);
    expect(NANO_TEXT_OPTIONS.expectedInputs).toEqual([{ type: "text", languages: ["en"] }]);
  });
});
