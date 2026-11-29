import { describe, expect, it } from "vitest";
import { MAX_SCENE_CHARS, parseScene, SCENE_JSON_SCHEMA, SCENE_PROMPT } from "./scenePrompt";

describe("parseScene (P85)", () => {
  it("returns the trimmed scene", () => {
    expect(parseScene('{"scene":"  A mug on the   kitchen counter. "}')).toBe("A mug on the kitchen counter.");
  });

  it("returns null for an empty scene, junk, or a missing field", () => {
    expect(parseScene('{"scene":""}')).toBeNull();
    expect(parseScene('{"scene":"   "}')).toBeNull();
    expect(parseScene("not json")).toBeNull();
    expect(parseScene('{"x":1}')).toBeNull();
    expect(parseScene('{"scene":3}')).toBeNull();
  });

  it("caps a long scene with an ellipsis", () => {
    const out = parseScene(JSON.stringify({ scene: "word ".repeat(40) }))!;
    expect(out.length).toBeLessThanOrEqual(MAX_SCENE_CHARS);
    expect(out.endsWith("…")).toBe(true);
  });
});

describe("scene prompt (P85)", () => {
  it("asks for a short scene as JSON", () => {
    expect(MAX_SCENE_CHARS).toBe(80);
    expect(SCENE_PROMPT).toContain("at most 10 words");
    expect((SCENE_JSON_SCHEMA as { required: string[] }).required).toEqual(["scene"]);
  });
});
