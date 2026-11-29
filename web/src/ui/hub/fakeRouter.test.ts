import { describe, expect, it } from "vitest";
import { fakeRouter } from "./fakeRouter";

describe("fakeRouter describeScene (P85)", () => {
  it("returns canned scenes that change from call to call", async () => {
    const r = fakeRouter({ tickMs: 1_000_000 });
    const a = await r.describeScene!();
    const b = await r.describeScene!();
    expect(a?.scene).toBeTruthy();
    expect(a?.sourceName).toBeTruthy();
    expect(b?.scene).not.toBe(a?.scene);
    r.stop();
  });
});
