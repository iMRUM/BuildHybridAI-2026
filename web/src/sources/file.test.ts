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
  it("P84: a generated-only demo camera is not 'needs-input' before its clips load", () => {
    expect(createFileSource(doc("demo-hillside"), undefined).status()).not.toBe("needs-input");
  });
  it("P84: a demo camera with no clip yet fails to start with a plain reason", async () => {
    const s = createFileSource(doc("demo-lab"), undefined);
    await expect(s.start()).rejects.toThrow("Clips are still being generated");
  });
  it("P84: a demo camera reads its current clip each time it starts (shuffle, then restart)", async () => {
    const played: string[] = [];
    const orig = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
      played.push(this.src);
      return Promise.reject(new Error("stop here"));
    };
    try {
      const s = createFileSource(doc("demo-hallway"), undefined);
      await s.start().catch(() => {});
      sessionStorage.setItem("hg.demoClip.demo-hallway", "/demo/other.mp4"); // not listed: falls back to bundled
      await s.start().catch(() => {});
      expect(played).toHaveLength(2);
      expect(played.every((u) => u.endsWith("/demo/fall-hold.mp4"))).toBe(true);
    } finally {
      HTMLMediaElement.prototype.play = orig;
    }
  });
});
