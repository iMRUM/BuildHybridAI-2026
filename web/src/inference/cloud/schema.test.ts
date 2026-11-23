import { describe, expect, it } from "vitest";
import { audioSchema, parseAudio, parseVisual, soundsSchema } from "./schema";

const v = (o: Record<string, unknown>) => JSON.stringify({ match: true, confidence: 0.9, alertText: "Fire in the Kitchen.", note: "flame", ...o });
const r = (ruleId: string, o: Record<string, unknown> = {}) => ({ ruleId, match: true, confidence: 0.8, alertText: `${ruleId} heard.`, note: "n", ...o });

describe("parseVisual", () => {
  it("accepts a well-formed reply and sets the rule id", () => {
    expect(parseVisual(v({}), "unattended-fire")).toEqual({
      ruleId: "unattended-fire",
      match: true,
      confidence: 0.9,
      alertText: "Fire in the Kitchen.",
      note: "flame",
    });
  });

  it("clamps confidence to 0..1", () => {
    expect(parseVisual(v({ confidence: 1.7 }), "x")?.confidence).toBe(1);
    expect(parseVisual(v({ confidence: -0.2 }), "x")?.confidence).toBe(0);
  });

  it("empties alert text when there is no match", () => {
    expect(parseVisual(v({ match: false }), "x")?.alertText).toBe("");
  });

  it("cuts alert text to 140 characters", () => {
    expect(parseVisual(v({ alertText: "a".repeat(300) }), "x")?.alertText).toHaveLength(140);
  });

  it("rejects malformed replies", () => {
    expect(parseVisual("not json", "x")).toBeNull();
    expect(parseVisual(JSON.stringify({ confidence: 0.5, alertText: "", note: "" }), "x")).toBeNull();
    expect(parseVisual(v({ confidence: "0.9" }), "x")).toBeNull();
    expect(parseVisual("[]", "x")).toBeNull();
  });
});

describe("parseAudio", () => {
  const ids = ["smoke-alarm", "baby-crying"];

  it("maps results by id regardless of order", () => {
    const m = parseAudio(JSON.stringify({ results: [r("baby-crying"), r("smoke-alarm", { match: false })] }), ids);
    expect(m.get("smoke-alarm")?.match).toBe(false);
    expect(m.get("baby-crying")?.match).toBe(true);
  });

  it("ignores unknown ids and keeps the first duplicate", () => {
    const m = parseAudio(
      JSON.stringify({ results: [r("dog"), r("smoke-alarm", { confidence: 0.3 }), r("smoke-alarm", { confidence: 0.9 })] }),
      ids,
    );
    expect(m.has("dog")).toBe(false);
    expect(m.get("smoke-alarm")?.confidence).toBe(0.3);
  });

  it("leaves a missing rule out of the map", () => {
    const m = parseAudio(JSON.stringify({ results: [r("smoke-alarm")] }), ids);
    expect(m.has("baby-crying")).toBe(false);
    expect(m.size).toBe(1);
  });

  it("returns an empty map for non-JSON", () => {
    expect(parseAudio("nope", ids).size).toBe(0);
  });
});

describe("audioSchema", () => {
  it("restricts ruleId to the asked ids", () => {
    const json = JSON.parse(JSON.stringify(audioSchema(["a", "b"])));
    expect(json.properties.results.items.properties.ruleId.enum).toEqual(["a", "b"]);
  });
});

describe("audioSchema with source (P46)", () => {
  it("adds a source property ordered before results", () => {
    const json = JSON.parse(JSON.stringify(audioSchema(["a"], { source: true })));
    expect(json.properties.source).toBeDefined();
    expect(json.propertyOrdering).toEqual(["source", "results"]);
  });

  it("is unchanged without options", () => {
    expect(JSON.stringify(audioSchema(["a"], {}))).toBe(JSON.stringify(audioSchema(["a"])));
    expect(JSON.parse(JSON.stringify(audioSchema(["a"]))).properties.source).toBeUndefined();
  });
});

describe("soundsSchema (P69)", () => {
  it("orders sounds before results", () => {
    const json = JSON.parse(JSON.stringify(soundsSchema(["a"])));
    expect(json.properties.sounds).toBeDefined();
    expect(json.properties.results.items.properties.ruleId.enum).toEqual(["a"]);
    expect(json.propertyOrdering).toEqual(["sounds", "results"]);
  });
  it("has no results when no rule is asked", () => {
    const json = JSON.parse(JSON.stringify(soundsSchema([])));
    expect(json.properties.sounds).toBeDefined();
    expect(json.properties.results).toBeUndefined();
  });
});
