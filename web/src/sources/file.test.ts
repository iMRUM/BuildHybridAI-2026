import { describe, expect, it } from "vitest";
import type { Source } from "../rules/model";
import { createFileSource } from "./file";

const doc = (id: string): Source => ({ id, name: "Cam", room: "Hallway", kind: "file", modalities: ["video"] });

describe("createFileSource", () => {
  it("plays a demo camera's bundled clip with no picked file or binding (blocked storage, reload)", () => {
    expect(createFileSource(doc("demo-hallway"), undefined).status()).not.toBe("needs-input");
  });
  it("still asks for the file for any other camera without one", () => {
    expect(createFileSource(doc("cam-1"), undefined).status()).toBe("needs-input");
  });
});
