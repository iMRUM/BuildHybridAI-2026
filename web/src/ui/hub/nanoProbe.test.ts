import { describe, expect, it } from "vitest";
import { NANO_VISION_OPTIONS } from "../../inference/nanoOptions";
import { probeNano } from "./nanoProbe";

describe("probeNano", () => {
  it("asks for English output (P94)", async () => {
    let arg: unknown;
    const s = await probeNano({
      LanguageModel: {
        availability: async (o?: unknown) => {
          arg = o;
          return "available";
        },
      },
    });
    expect(s).toEqual({ state: "available" });
    expect(arg).toEqual(NANO_VISION_OPTIONS);
  });

  it("treats a throw as unavailable", async () => {
    const s = await probeNano({
      LanguageModel: {
        availability: async () => {
          throw new Error("boom");
        },
      },
    });
    expect(s).toEqual({ state: "unavailable" });
  });
});
