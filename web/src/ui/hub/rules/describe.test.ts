import { describe, expect, it } from "vitest";
import type { SoundDoc } from "../../../actions/soundsRepo";
import type { Source } from "../../../rules/model";
import { describeActions, describeSources } from "./describe";

const cam: Source = { id: "s1", name: "Kitchen cam", room: "Kitchen", kind: "local", modalities: ["video"] };
const mic: Source = { id: "s2", name: "Nursery mic", room: "Nursery", kind: "local", modalities: ["audio"] };
const up = { id: "u1", name: "Hiss" } as SoundDoc;

describe("describeSources", () => {
  it("names all cameras or all mics", () => {
    expect(describeSources("all", "visual", [cam])).toBe("All cameras");
    expect(describeSources("all", "audio", [mic])).toBe("All mics");
  });
  it("lists source names and marks unknown ids", () => {
    expect(describeSources(["s1", "gone"], "visual", [cam, mic])).toBe("Kitchen cam, removed source");
  });
});

describe("describeActions", () => {
  it("long form spells actions out for the rule card (P88)", () => {
    expect(describeActions([{ type: "push" }, { type: "siren" }], [], true)).toBe("Push to phones, Siren on the hub");
    expect(describeActions([{ type: "escalate" }], [], true)).toBe("Escalate to backup contacts");
    expect(describeActions([{ type: "sound", sound: "bark", on: "detecting" }], [], true)).toBe("Play bark on the device that saw it");
    expect(describeActions([{ type: "speak", text: "Off!", on: "hub" }], [], true)).toBe("Say “Off!” on the hub");
    expect(describeActions([], [], true)).toBe("no actions");
  });
  it("joins action names", () => {
    expect(describeActions([{ type: "push" }, { type: "siren" }, { type: "escalate" }], [])).toBe("push · siren · escalate");
  });
  it("describes spoken phrases", () => {
    expect(describeActions([{ type: "speak", text: "Off!", on: "hub" }], [])).toBe("say “Off!” on hub");
  });
  it("describes sounds by name and target", () => {
    expect(describeActions([{ type: "sound", sound: "bark", on: "detecting" }], [])).toBe("sound: bark on detecting device");
    expect(describeActions([{ type: "sound", sound: "u1", on: "hub" }], [up])).toBe("sound: Hiss on hub");
  });
  it("says when there are none", () => {
    expect(describeActions([], [])).toBe("no actions");
  });
});
