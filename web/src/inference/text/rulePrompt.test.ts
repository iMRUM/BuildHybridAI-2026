import { describe, expect, it } from "vitest";
import { MAX_SENTENCE_CHARS, RULE_DRAFT_JSON_SCHEMA, ruleDraftCloudSchema, ruleWriterPrompt } from "./rulePrompt";

describe("ruleWriterPrompt", () => {
  it("puts the sentence in <sentence> and lists every room", () => {
    const p = ruleWriterPrompt("  tell me if the dog gets on the sofa ", ["Living room", "Kitchen"]);
    expect(p).toContain("<sentence>tell me if the dog gets on the sofa</sentence>");
    expect(p).toContain("Living room");
    expect(p).toContain("Kitchen");
  });

  it("caps a long sentence", () => {
    const p = ruleWriterPrompt("a".repeat(400), []);
    expect(p).toContain(`<sentence>${"a".repeat(MAX_SENTENCE_CHARS)}</sentence>`);
    expect(p).not.toContain("a".repeat(MAX_SENTENCE_CHARS + 1));
  });
});

describe("rule draft schemas", () => {
  it("require detect and modality", () => {
    expect(RULE_DRAFT_JSON_SCHEMA.required).toEqual(expect.arrayContaining(["understood", "detect", "modality"]));
    expect(ruleDraftCloudSchema().properties).toHaveProperty("detect");
  });
});
