import { describe, expect, it } from "vitest";
import { reachedNoPhone } from "./noPhone";

describe("reachedNoPhone (P61)", () => {
  it("is true only when the primary push reached no device", () => {
    expect(reachedNoPhone({ notifyResult: "no-devices" })).toBe(true);
    expect(reachedNoPhone({ notifyResult: "sent" })).toBe(false);
    expect(reachedNoPhone({ notifyResult: null })).toBe(false);
    expect(reachedNoPhone({})).toBe(false);
  });
});
