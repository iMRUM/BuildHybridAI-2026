import { describe, expect, it } from "vitest";
import { MAX_SENTENCE_CHARS, RULE_DRAFT_JSON_SCHEMA, ruleDraftCloudSchema, ruleWriterPrompt } from "./rulePrompt";

describe("ruleWriterPrompt", () => {
  it("puts the sentence in <sentence> and lists every room", () => {
    const p = ruleWriterPrompt("  tell me if the dog gets on the sofa ", ["Living room", "Kitchen"]);
    expect(p).toContain("<sentence>tell me if the dog gets on the sofa</sentence>");
    expect(p).toContain("Living room");
    expect(p).toContain("Kitchen");
  });

  // P48 eval: Nano drafted rules for the weather, the stock market, emails and reminders,
  // ignored stated cooldowns, and left out escalate for "call my backup contacts".
  it("names things that are not rules, stated cooldowns and backup contacts", () => {
    const p = ruleWriterPrompt("x", []);
    for (const s of ["weather", "stock", "email", "reminder", "greeting"]) expect(p.toLowerCase()).toContain(s);
    expect(p).toContain("once an hour");
    expect(p).toContain("3600");
    expect(p).toContain("backup contacts");
  });

  it("speaks of any watched place, not only a home (P121)", () => {
    const p = ruleWriterPrompt("x", ["Beach", "Classroom"]);
    for (const s of ["home owner", "in a home", "Rooms in this home", "the whole home", "home-safety monitor"]) expect(p).not.toContain(s);
    expect(p).toContain("Places watched here (rooms or areas):\n- Beach\n- Classroom");
    // P121 Nano eval: "indoors or outdoors" made Nano accept "tell me if it rains in Paris".
    expect(p).not.toContain("indoors or outdoors");
    expect(p).toContain("the weather somewhere else");
    expect(p).toContain("covers every place");
    expect(ruleWriterPrompt("x", [])).toContain("(no places set up yet)");
  });

  // P121 review: "at one of these places" with an empty list could reject every sentence on a new hub.
  it("does not tie understood to the place list, so a hub with no sources still gets drafts", () => {
    const p = ruleWriterPrompt("x", []);
    expect(p).toContain("could hear at a watched place;");
    expect(p).not.toContain("one of these places");
  });

  it("caps a long sentence", () => {
    const p = ruleWriterPrompt("a".repeat(400), []);
    expect(p).toContain(`<sentence>${"a".repeat(MAX_SENTENCE_CHARS)}</sentence>`);
    expect(p).not.toContain("a".repeat(MAX_SENTENCE_CHARS + 1));
  });
});

describe("rule draft schemas", () => {
  it("ask for an optional 2-3 word label (P91)", () => {
    expect(ruleWriterPrompt("x", [])).toContain('- label: 2 or 3 words naming what is watched for, e.g. "Cat on counter" or "Smoke alarm".');
    expect(RULE_DRAFT_JSON_SCHEMA.properties).toHaveProperty("label", { type: "string" });
    expect(RULE_DRAFT_JSON_SCHEMA.required).not.toContain("label");
    expect(ruleDraftCloudSchema().properties).toHaveProperty("label");
    expect(ruleDraftCloudSchema().optionalProperties).toContain("label");
  });

  it("require detect and modality", () => {
    expect(RULE_DRAFT_JSON_SCHEMA.required).toEqual(expect.arrayContaining(["understood", "detect", "modality"]));
    expect(ruleDraftCloudSchema().properties).toHaveProperty("detect");
  });
});
