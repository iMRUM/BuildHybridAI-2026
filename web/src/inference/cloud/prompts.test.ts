import { describe, expect, it } from "vitest";
import { BUILTINS } from "../../rules/builtins";
import type { Rule } from "../../rules/model";
import { CLOUD_PROMPTS, LATEST_PROMPT_VERSION } from "./prompts";
import type { AudioInput, Frame, VisualInput } from "./types";

const rule = (id: string): Rule => {
  const r = BUILTINS.find((b) => b.id === id);
  if (!r) throw new Error(id);
  return r;
};
const frames: Frame[] = [1000, 1500, 2000, 2500].map((atMs) => ({ mimeType: "image/jpeg", data: "AAAA", atMs }));
const visual = (over: Partial<VisualInput> = {}): VisualInput => ({
  rule: rule("unattended-fire"),
  frames,
  device: null,
  room: "Kitchen",
  sourceName: "Laptop camera",
  unattended: true,
  ...over,
});
const prompt = CLOUD_PROMPTS[LATEST_PROMPT_VERSION];

describe("cloud prompts", () => {
  it("has the latest version registered", () => {
    expect(prompt).toBeDefined();
  });

  it("visual fire prompt includes the candle lesson, room and unattended phrase", () => {
    const p = prompt.visual(visual());
    expect(p).toContain("including a candle");
    expect(p).toContain("Kitchen");
    expect(p).toContain("no one is in the room");
  });

  it("omits the unattended phrase when the room is attended", () => {
    expect(prompt.visual(visual({ unattended: false }))).not.toContain("no one is in the room");
  });

  it("gives frame offsets relative to the first frame", () => {
    const p = prompt.visual(visual());
    expect(p).toContain("0.0 s");
    expect(p).toContain("1.5 s");
  });

  it("includes the on-device note only when present", () => {
    const withDevice = prompt.visual(
      visual({ device: { match: true, confidence: 0.8, personPresent: false, note: "orange glow by stove", latencyMs: 5000 } }),
    );
    expect(withDevice).toContain("orange glow by stove");
    expect(prompt.visual(visual())).not.toMatch(/on-device/i);
  });

  it("asks about the whole sequence for a fallen person", () => {
    const p = prompt.visual(visual({ rule: rule("person-fallen"), unattended: null }));
    expect(p).toMatch(/bending down/i);
  });

  it("v2 audio prompt warns about lookalike sounds for built-in rules", () => {
    const input: AudioInput = {
      rules: [rule("smoke-alarm"), rule("baby-crying")],
      clip: { mimeType: "audio/webm", data: "AAAA", durationMs: 5000 },
      room: "Hall",
      sourceName: "Mic",
    };
    const p = CLOUD_PROMPTS[2].audio(input);
    expect(p).toMatch(/microwave/i);
    expect(p).toMatch(/kettle/i);
    expect(p).toMatch(/cat/i);
    expect(CLOUD_PROMPTS[1].audio(input)).not.toMatch(/microwave/i);
  });

  it("v3 adds a beep-pattern checklist for the smoke alarm only when that rule is asked", () => {
    const base = { clip: { mimeType: "audio/webm", data: "AAAA", durationMs: 5000 }, room: "Hall", sourceName: "Mic" };
    const withAlarm = CLOUD_PROMPTS[3].audio({ ...base, rules: [rule("smoke-alarm"), rule("baby-crying")] });
    expect(withAlarm).toMatch(/continuous/i);
    expect(withAlarm).toMatch(/keeps? (going|repeating)/i);
    expect(CLOUD_PROMPTS[3].audio({ ...base, rules: [rule("baby-crying")] })).not.toMatch(/beeps? pattern checklist/i);
    expect(CLOUD_PROMPTS[3].visual(visual())).toBe(CLOUD_PROMPTS[1].visual(visual()));
  });

  it("v4 spells out what counts for glass and help only when those rules are asked, and leaves v2 alone", () => {
    const base = { clip: { mimeType: "audio/webm", data: "AAAA", durationMs: 5000 }, room: "Hall", sourceName: "Mic" };
    const all = { ...base, rules: [rule("smoke-alarm"), rule("baby-crying"), rule("glass-breaking"), rule("call-for-help")] };
    const p = CLOUD_PROMPTS[4].audio(all);
    expect(p).toMatch(/heavy object hitting the floor[^.]*counts/i);
    expect(p).toMatch(/scream[^.]*without words[^.]*counts/i);
    expect(p).toMatch(/children (squealing|shrieking)[^.]*(do|does) not count/i);
    const babyOnly = CLOUD_PROMPTS[4].audio({ ...base, rules: [rule("baby-crying")] });
    expect(babyOnly).not.toMatch(/heavy object hitting the floor/i);
    expect(babyOnly).not.toMatch(/without words/i);
    expect(CLOUD_PROMPTS[2].audio(all)).not.toMatch(/heavy object hitting the floor/i);
    expect(CLOUD_PROMPTS[4].visual(visual())).toBe(CLOUD_PROMPTS[1].visual(visual()));
  });

  it("v5 adds only the call-for-help guidance from v4, not the glass guidance", () => {
    const base = { clip: { mimeType: "audio/webm", data: "AAAA", durationMs: 5000 }, room: "Hall", sourceName: "Mic" };
    const all = { ...base, rules: [rule("smoke-alarm"), rule("baby-crying"), rule("glass-breaking"), rule("call-for-help")] };
    const p = CLOUD_PROMPTS[5].audio(all);
    expect(p).toMatch(/scream[^.]*without words[^.]*counts/i);
    expect(p).not.toMatch(/heavy object hitting the floor/i);
    expect(CLOUD_PROMPTS[5].audio({ ...base, rules: [rule("baby-crying")] })).toBe(CLOUD_PROMPTS[2].audio({ ...base, rules: [rule("baby-crying")] }));
    expect(CLOUD_PROMPTS[5].visual(visual())).toBe(CLOUD_PROMPTS[1].visual(visual()));
  });

  it("v2 keeps the v1 visual wording", () => {
    expect(CLOUD_PROMPTS[2].visual(visual())).toBe(CLOUD_PROMPTS[1].visual(visual()));
  });

  it("audio prompt lists every rule id and detect text", () => {
    const input: AudioInput = {
      rules: [rule("smoke-alarm"), rule("baby-crying")],
      clip: { mimeType: "audio/webm", data: "AAAA", durationMs: 5000 },
      room: "Nursery",
      sourceName: "Hub mic",
    };
    const p = prompt.audio(input);
    for (const r of input.rules) {
      expect(p).toContain(r.id);
      expect(p).toContain(r.detect);
    }
    expect(p).toContain("Nursery");
  });
});

describe("prompt v6 (P46)", () => {
  const audio: AudioInput = {
    rules: [rule("smoke-alarm"), rule("call-for-help")],
    clip: { mimeType: "audio/wav", data: "A", durationMs: 5000 },
    room: "Kitchen",
    sourceName: "Mic",
  };
  it("asks for the source first and keeps v5's help guidance", () => {
    const p = CLOUD_PROMPTS[6].audio(audio);
    expect(p).toContain('First fill "source"');
    expect(p).toContain("call-for-help also matches");
    expect(CLOUD_PROMPTS[6].audioSource).toBe(true);
  });
  it("leaves v5 and the default alone", () => {
    expect(CLOUD_PROMPTS[5].audio(audio)).not.toContain('First fill "source"');
    expect(LATEST_PROMPT_VERSION).toBe(5);
  });
});
