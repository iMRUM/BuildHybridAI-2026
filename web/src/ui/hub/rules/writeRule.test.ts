import { describe, expect, it, vi } from "vitest";
import type { TextAssistant } from "../../../inference/text";
import { CapReachedError } from "../../../inference/router/cap";
import type { Source } from "../../../rules/model";
import { failMessage, parseRuleDraft, UNREACHABLE_MESSAGE, writeRule } from "./writeRule";

const living: Source = { id: "cam1", name: "Sofa cam", room: "Living room", kind: "local", modalities: ["video"] };
const kitchenMic: Source = { id: "mic1", name: "Kitchen mic", room: "Kitchen", kind: "local", modalities: ["audio"] };
const hall: Source = { id: "cam2", name: "Hall cam", room: "Hallway", kind: "webrtc", modalities: ["video"] };
const sources = [living, kitchenMic, hall];

const sofa = { detect: "A dog on the sofa", modality: "visual", rooms: ["living room"], severity: "info", actions: [{ type: "push" }], cooldownSec: 30 };
const j = (o: object) => JSON.stringify(o);

describe("parseRuleDraft", () => {
  it("a visual draft maps the room to its camera", () => {
    const r = parseRuleDraft(j(sofa), sources);
    expect(r).toEqual({
      ok: true,
      notes: [],
      cooldownStated: false,
      draft: {
        name: "A dog on the sofa",
        label: "A dog on the sofa",
        detect: "A dog on the sofa",
        modality: "visual",
        sources: ["cam1"],
        severity: "info",
        actions: [{ type: "push" }],
        cooldownSec: 1800, // P105: nothing stated, so the Info default
        confirmInCloud: false,
        enabled: true,
      },
    });
  });

  it("takes the model's short label, capitalised and cut to 24 (P91)", () => {
    const r = parseRuleDraft(j({ ...sofa, label: "  dog on   sofa " }), sources);
    expect(r.ok && r.draft.label).toBe("Dog on sofa");
    const long = parseRuleDraft(j({ ...sofa, label: "a dog that climbs onto the living room sofa" }), sources);
    // Cut at 23 characters, the trailing space dropped, then "…": never "onto …".
    expect(long.ok && long.draft.label).toBe("A dog that climbs onto…");
  });

  it("without a usable label, derives one from what to watch for (P91)", () => {
    const r = parseRuleDraft(j({ ...sofa, label: " ", detect: "A cat standing on the kitchen counter" }), sources);
    expect(r.ok && r.draft.label).toBe("A cat standing on the k…");
  });

  it("an audio draft maps the room to its mic", () => {
    const r = parseRuleDraft(j({ ...sofa, detect: "A dog barking", modality: "audio", rooms: ["Kitchen"] }), sources);
    expect(r.ok && r.draft.modality).toBe("audio");
    expect(r.ok && r.draft.sources).toEqual(["mic1"]);
  });

  it("parses a reply wrapped in a ```json fence", () => {
    const r = parseRuleDraft("```json\n" + j(sofa) + "\n```", sources);
    expect(r.ok).toBe(true);
  });

  it("room names match regardless of case and spacing", () => {
    const r = parseRuleDraft(j({ ...sofa, rooms: ["  LIVING   room "] }), sources);
    expect(r.ok && r.draft.sources).toEqual(["cam1"]);
  });

  it("rejects a reply that isn't JSON", () => {
    expect(parseRuleDraft("not json", sources)).toEqual({ ok: false, reason: "the reply wasn't valid JSON" });
    expect(parseRuleDraft("[1]", sources)).toEqual({ ok: false, reason: "the reply wasn't a rule" });
  });

  it("rejects a draft without a sentence or with an unknown modality", () => {
    expect(parseRuleDraft(j({ ...sofa, detect: "  " }), sources)).toEqual({ ok: false, reason: "it didn't say what to watch for" });
    expect(parseRuleDraft(j({ ...sofa, modality: "smell" }), sources)).toEqual({
      ok: false,
      reason: "it didn't say whether to look or listen",
    });
  });

  it("an unknown room falls back to all cameras with a note", () => {
    const r = parseRuleDraft(j({ ...sofa, rooms: ["Garage"] }), sources);
    expect(r.ok && r.draft.sources).toBe("all");
    expect(r.ok && r.notes).toEqual(['No camera in "Garage", so it watches all cameras.']);
    const a = parseRuleDraft(j({ ...sofa, modality: "audio", rooms: ["Garage"] }), sources);
    expect(a.ok && a.notes).toEqual(['No mic in "Garage", so it listens to all mics.']);
  });

  it("no sources at all gives all, and no rooms gives all without a note", () => {
    const r = parseRuleDraft(j(sofa), []);
    expect(r.ok && r.draft.sources).toBe("all");
    const n = parseRuleDraft(j({ ...sofa, rooms: [] }), sources);
    expect(n.ok && n.draft.sources).toBe("all");
    expect(n.ok && n.notes).toEqual([]);
  });

  it("every room in the home means the whole home: all, no notes", () => {
    const r = parseRuleDraft(j({ ...sofa, modality: "audio", rooms: ["Living room", "Kitchen", "Hallway"] }), sources);
    expect(r.ok && r.draft.sources).toBe("all");
    expect(r.ok && r.notes).toEqual([]);
  });

  it("a camera room is not used for a sound rule", () => {
    const r = parseRuleDraft(j({ ...sofa, modality: "audio", rooms: ["Living room"] }), sources);
    expect(r.ok && r.draft.sources).toBe("all");
  });

  it("drops made-up actions, dedupes, and fixes a bad sound target", () => {
    const r = parseRuleDraft(
      j({ ...sofa, actions: [{ type: "call" }, { type: "push" }, { type: "push" }, { type: "sound", sound: "bark", on: "moon" }, { type: "sound", sound: "moo" }] }),
      sources,
    );
    expect(r.ok && r.draft.actions).toEqual([{ type: "push" }, { type: "sound", sound: "bark", on: "detecting" }]);
    expect(r.ok && r.notes).toEqual(["Left out an action Hearthguard doesn't have."]);
  });

  it("escalate without push gets a push first, like the picker", () => {
    const r = parseRuleDraft(j({ ...sofa, actions: [{ type: "escalate" }] }), sources);
    expect(r.ok && r.draft.actions).toEqual([{ type: "push" }, { type: "escalate" }]);
  });

  it("clamps the cooldown and defaults an unknown severity, with notes", () => {
    const r = parseRuleDraft(j({ ...sofa, cooldownSec: 999999, severity: "urgent" }), sources);
    expect(r.ok && r.draft.cooldownSec).toBe(86400);
    expect(r.ok && r.draft.severity).toBe("info");
    expect(r.ok && r.notes).toEqual(expect.arrayContaining(["Cooldown adjusted to 86400 s.", "Severity set to Info."]));
    const m = parseRuleDraft(j({ ...sofa, cooldownSec: "soon" }), sources);
    expect(m.ok && m.draft.cooldownSec).toBe(1800);
  });

  it('fixes "An" before a consonant and keeps it before a vowel', () => {
    const r = parseRuleDraft(j({ ...sofa, detect: "An cat on the counter" }), sources);
    expect(r.ok && r.draft.detect).toBe("A cat on the counter");
    const e = parseRuleDraft(j({ ...sofa, detect: "An owl at the window" }), sources);
    expect(e.ok && e.draft.detect).toBe("An owl at the window");
  });

  it("rejects a sentence the model says it didn't understand", () => {
    expect(parseRuleDraft(j({ ...sofa, understood: false }), sources)).toEqual({
      ok: false,
      reason: "it didn't read as something to watch or listen for",
    });
    expect(parseRuleDraft(j({ ...sofa, understood: true }), sources).ok).toBe(true);
  });

  it('"bark if…" gets a bark on the detecting device instead of a push', () => {
    const r = parseRuleDraft(j(sofa), sources, "bark if the cat is on the kitchen counter");
    expect(r.ok && r.draft.actions).toEqual([{ type: "sound", sound: "bark", on: "detecting" }]);
    const p = parseRuleDraft(j(sofa), sources, "play a chime and tell me when the door opens");
    expect(p.ok && p.draft.actions).toEqual([{ type: "push" }, { type: "sound", sound: "chime", on: "detecting" }]);
    const n = parseRuleDraft(j(sofa), sources, "tell me if the dog barks");
    expect(n.ok && n.draft.actions).toEqual([{ type: "push" }]);
  });

  it("the sound check ignores noun phrases that start with a sound word", () => {
    for (const s of ["Chime from the front door", "Clap of thunder at night", "Bark coming from the yard"]) {
      const r = parseRuleDraft(j(sofa), sources, s);
      expect(r.ok && r.draft.actions).toEqual([{ type: "push" }]);
    }
  });

  it("the sound check keeps a sound the model chose", () => {
    const r = parseRuleDraft(
      j({ ...sofa, actions: [{ type: "sound", sound: "chime", on: "hub" }] }),
      sources,
      "chime when the front door opens",
    );
    expect(r.ok && r.draft.actions).toEqual([{ type: "sound", sound: "chime", on: "hub" }]);
  });

  it("escalate keeps its push even when the sound check drops push", () => {
    const r = parseRuleDraft(
      j({ ...sofa, actions: [{ type: "push" }, { type: "escalate" }] }),
      sources,
      "bark if someone breaks in and call my backup contacts",
    );
    expect(r.ok && r.draft.actions).toEqual([{ type: "push" }, { type: "escalate" }, { type: "sound", sound: "bark", on: "detecting" }]);
  });

  it("a room without a camera is left out when another room matched", () => {
    const r = parseRuleDraft(j({ ...sofa, rooms: ["Living room", "Garage"] }), sources);
    expect(r.ok && r.draft.sources).toEqual(["cam1"]);
    expect(r.ok && r.notes).toEqual(['No camera in "Garage", so it was left out.']);
  });

  // P48 eval: Nano missed these on every repeat.
  it('the sound check reads "clap to scare the cat if…" and "chime everywhere when…"', () => {
    const c = parseRuleDraft(j(sofa), sources, "clap to scare the cat if it jumps on the dining table");
    expect(c.ok && c.draft.actions).toEqual([{ type: "sound", sound: "clap", on: "detecting" }]);
    const e = parseRuleDraft(j(sofa), sources, "chime everywhere when the baby wakes up crying");
    expect(e.ok && e.draft.actions).toEqual([{ type: "sound", sound: "chime", on: "all" }]);
    const n = parseRuleDraft(j(sofa), sources, "Clap of thunder at night");
    expect(n.ok && n.draft.actions).toEqual([{ type: "push" }]);
  });

  it("a cooldown the owner states replaces the default", () => {
    const cool = (s: string, sec = 30) => {
      const r = parseRuleDraft(j({ ...sofa, cooldownSec: sec }), sources, s);
      return r.ok ? r.draft.cooldownSec : null;
    };
    expect(cool("tell me if the cat is on the counter, at most once an hour")).toBe(3600);
    expect(cool("let me know when the dog barks but not more than every 10 minutes")).toBe(600);
    expect(cool("tell me if the TV is on, once every 2 hours")).toBe(7200);
    expect(cool("tell me if the dog barks, no more than once a day")).toBe(86_400);
    expect(cool("tell me if the dog is on the sofa every 30 seconds")).toBe(30);
    expect(cool("tell me if the dog gets on the sofa")).toBe(1800);
    // P105: no stated cooldown takes the alert type's default.
    const crit = parseRuleDraft(j({ ...sofa, severity: "critical", cooldownSec: 30 }), sources, "tell me if the stove smokes");
    expect(crit.ok && crit.draft.cooldownSec).toBe(60);
    // P105 review I1: whether the cooldown was stated travels with the draft.
    const stated = (sentence: string, sec = 30) => {
      const r = parseRuleDraft(j({ ...sofa, cooldownSec: sec }), sources, sentence);
      return r.ok ? r.cooldownStated : null;
    };
    expect(stated("tell me if the dog gets on the sofa, at most once every 30 minutes")).toBe(true);
    expect(stated("tell me if the dog gets on the sofa")).toBe(false);
    expect(stated("tell me if the dog gets on the sofa", 600)).toBe(true);
    // A value the model chose itself is kept.
    expect(cool("tell me if the cat is on the counter, at most once an hour", 1800)).toBe(1800);
    // P112: "every hour" (no count) and "every half hour".
    expect(cool("tell me if the cat is on the counter, every hour")).toBe(3600);
    expect(cool("tell me if the dog barks, at most every half hour")).toBe(1800);
    expect(cool("tell me if the dog barks, every half an hour")).toBe(1800);
    // P112 review: a "once …" cooldown wins over an earlier bare "every day"; a bare "every second",
    // "every minute" or "every day" says how often the event happens, not a cooldown.
    expect(cool("every day, tell me if the dog is on the sofa, at most once an hour")).toBe(3600);
    expect(cool("tell me if the door opens every day at most once every 2 hours")).toBe(7200);
    expect(stated("tell me if the dog barks every second")).toBe(false);
    expect(stated("tell me if the dog barks every minute or so")).toBe(false);
    expect(stated("tell me if the cat eats, every day at 5pm")).toBe(false);
    expect(stated("tell me if the cat is on the counter, every hour")).toBe(true);
    expect(stated("tell me if the dog barks, every half an hour")).toBe(true);
    expect(stated("tell me if the dog gets on the sofa every other day")).toBe(false);
  });

  it('"call my backup contacts" adds escalate (with its push) when the model left it out', () => {
    const r = parseRuleDraft(
      j({ ...sofa, actions: [{ type: "siren" }] }),
      sources,
      "if there's a fire in the kitchen sound the siren and call my backup contacts",
    );
    expect(r.ok && r.draft.actions).toEqual([{ type: "push" }, { type: "siren" }, { type: "escalate" }]);
    const n = parseRuleDraft(j(sofa), sources, "tell me if the dog gets on the sofa");
    expect(n.ok && n.draft.actions).toEqual([{ type: "push" }]);
  });

  it("a question or a reminder is not a rule, whatever the model says", () => {
    for (const s of ["what's the weather like today?", "hello, how are you?", "how many rules do I have?", "remind me to buy milk tomorrow"]) {
      const r = parseRuleDraft(j(sofa), sources, s);
      expect(r.ok, s).toBe(false);
    }
    for (const s of ["can you tell me if the dog gets on the sofa?", "will you let me know when the baby cries?"]) {
      expect(parseRuleDraft(j(sofa), sources, s).ok, s).toBe(true);
    }
  });

  it("trims an over-long sentence to the rule limit", () => {
    const r = parseRuleDraft(j({ ...sofa, detect: "x".repeat(400) }), sources);
    expect(r.ok && r.draft.detect.length).toBe(300);
  });
});

describe("failMessage", () => {
  it("is the exact copy", () => {
    expect(failMessage("the reply wasn't valid JSON")).toBe(
      "Couldn't turn that into a rule: the reply wasn't valid JSON. Try rephrasing, or fill in the form yourself.",
    );
  });
});

describe("writeRule", () => {
  it("asks in JSON mode with the household's rooms and returns the draft and source", async () => {
    const ask = vi.fn(async () => ({ text: j(sofa), source: "device" as const, latencyMs: 5 }));
    const r = await writeRule({ ask } as TextAssistant, "tell me if the dog gets on the sofa", sources);
    expect(r.ok && r.source).toBe("device");
    expect(r.ok && r.draft.sources).toEqual(["cam1"]);
    const [prompt, opts] = ask.mock.calls[0] as unknown as [string, { json: { device: unknown; cloud: unknown } }];
    expect(prompt).toContain("Living room");
    expect(prompt).toContain("Hallway");
    expect(opts.json.device).toBeTruthy();
    expect(opts.json.cloud).toBeTruthy();
  });

  it("the unreachable message points at Advanced, not at the wording (P88)", () => {
    expect(UNREACHABLE_MESSAGE).toBe("Gemini couldn't be reached. Your sentence is in Advanced below: pick where and what happens, then save.");
  });

  it("a failed call becomes the unreachable message, raw error to the console", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const ask = vi.fn(async () => {
      throw new Error("An unknown error occurred: kErrorUnknown");
    });
    await expect(writeRule({ ask } as TextAssistant, "x", sources)).resolves.toEqual({
      ok: false,
      message: UNREACHABLE_MESSAGE,
      cause: "unreachable",
    });
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it("asks with the ruleWriter cost kind (P50)", async () => {
    const ask = vi.fn(async () => ({ text: j(sofa), source: "device" as const, latencyMs: 5 }));
    await writeRule({ ask } as TextAssistant, "tell me if the dog gets on the sofa", sources);
    expect((ask.mock.calls[0] as unknown as [string, { kind: string }])[1].kind).toBe("ruleWriter");
  });

  it("the daily cloud limit is shown as it is (P50)", async () => {
    const ask = vi.fn(async () => {
      throw new CapReachedError();
    });
    await expect(writeRule({ ask } as TextAssistant, "x", sources)).resolves.toEqual({
      ok: false,
      message: "Daily cloud limit reached on this laptop. It resets at midnight.",
      cause: "cap",
    });
  });

  it("a cloud paused by the owner says so, not 'tomorrow' (P58)", async () => {
    const ask = vi.fn(async () => {
      throw new CapReachedError("paused");
    });
    await expect(writeRule({ ask } as TextAssistant, "x", sources)).resolves.toEqual({
      ok: false,
      message: "Cloud AI is paused by the owner.",
      cause: "cap",
    });
  });

  it("a bad reply becomes the failure message", async () => {
    const ask = vi.fn(async () => ({ text: "nope", source: "cloud" as const, latencyMs: 5 }));
    await expect(writeRule({ ask } as TextAssistant, "x", sources)).resolves.toEqual({
      ok: false,
      message: failMessage("the reply wasn't valid JSON"),
      cause: "unparsed",
    });
  });
});
