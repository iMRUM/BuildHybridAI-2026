import { describe, expect, it } from "vitest";
import { whereBadge } from "./where";

describe("whereBadge", () => {
  it.each([
    ["on-device", "On this laptop", "device"],
    ["cloud ✓", "Cloud confirmed", "cloud"],
    ["cloud ✗", "Cloud said no", "cloud"],
    ["cloud ?", "Cloud didn't answer", "cloud"],
    ["cloud vision", "Checked in the cloud", "cloud"],
    ["audio · cloud", "Sound checked in the cloud", "cloud"],
  ] as const)("%s → %s", (badge, label, where) => {
    expect(whereBadge(badge)).toMatchObject({ label, where });
  });
  it.each(["on-device", "cloud ✓", "cloud ✗", "cloud ?", "cloud vision", "audio · cloud"] as const)("%s has a sentence title (P66)", (badge) => {
    const { title, label } = whereBadge(badge);
    expect(title).toMatch(/^[A-Z].*\.$/);
    expect(title).not.toBe(badge);
    expect(title).not.toBe(label);
  });
  it("on-device title stays true for a pending cloud check (never 'decided')", () => {
    // The pending path ("Checking in the cloud…") also shows the on-device badge.
    expect(whereBadge("on-device").title).not.toMatch(/decided/i);
  });
});
