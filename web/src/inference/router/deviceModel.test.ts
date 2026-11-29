import { afterEach, describe, expect, it } from "vitest";
import { downloadNano, nanoAvailability } from "./deviceModel";

const lm = (availability: () => Promise<string>) => ({ LanguageModel: { availability, create: async () => ({}) } });

describe("nanoAvailability", () => {
  afterEach(() => window.history.replaceState(null, "", "/"));

  it("passes through the known states", async () => {
    for (const s of ["available", "downloadable", "downloading", "unavailable"])
      expect(await nanoAvailability(lm(async () => s))).toBe(s);
  });

  it("treats a missing API, a throw or an unknown state as unavailable", async () => {
    expect(await nanoAvailability({})).toBe("unavailable");
    expect(
      await nanoAvailability(
        lm(async () => {
          throw new Error("boom");
        }),
      ),
    ).toBe("unavailable");
    expect(await nanoAvailability(lm(async () => "readily"))).toBe("unavailable");
  });

  it("honours ?nano=off", async () => {
    window.history.replaceState(null, "", "/debug/router?nano=off");
    expect(await nanoAvailability(lm(async () => "available"))).toBe("unavailable");
  });
});

describe("Nano requests say English (P94)", () => {
  it("availability and create ask for English output", async () => {
    const calls: { availability?: unknown; create?: Record<string, unknown> } = {};
    const g = {
      LanguageModel: {
        availability: async (o: unknown) => {
          calls.availability = o;
          return "available";
        },
        create: async (o: Record<string, unknown>) => {
          calls.create = o;
          return {};
        },
      },
    };
    await nanoAvailability(g);
    await downloadNano(() => {}, g);
    const en = [{ type: "text", languages: ["en"] }];
    expect((calls.availability as { expectedOutputs: unknown }).expectedOutputs).toEqual(en);
    expect(calls.create?.expectedOutputs).toEqual(en);
    expect(typeof calls.create?.monitor).toBe("function");
    // Same inputs for both, so availability matches what create will get.
    expect(calls.create?.expectedInputs).toEqual((calls.availability as { expectedInputs: unknown }).expectedInputs);
  });
});
