import { describe, expect, it } from "vitest";
import { checkAvailability } from "./availability";

describe("checkAvailability", () => {
  it("reports a missing Prompt API instead of throwing", async () => {
    expect(await checkAvailability({})).toBe("unavailable: Prompt API missing");
  });
  it("returns the Prompt API's availability for image + text input", async () => {
    let seen: unknown;
    const fake = {
      LanguageModel: {
        availability: async (opts: unknown) => {
          seen = opts;
          return "available";
        },
      },
    };
    expect(await checkAvailability(fake)).toBe("available");
    expect(JSON.stringify(seen)).toContain("image");
  });
  it("reports an availability() failure as text", async () => {
    const fake = { LanguageModel: { availability: async () => { throw new Error("boom"); } } };
    expect(await checkAvailability(fake)).toBe("error: boom");
  });
});
