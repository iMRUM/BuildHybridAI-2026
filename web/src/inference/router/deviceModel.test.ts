import { afterEach, describe, expect, it } from "vitest";
import { nanoAvailability } from "./deviceModel";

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
