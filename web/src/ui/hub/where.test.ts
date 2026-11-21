import { describe, expect, it } from "vitest";
import { whereBadge } from "./where";

describe("whereBadge", () => {
  it.each([
    ["on-device", "On this laptop", "device"],
    ["cloud ✓", "Cloud confirmed", "cloud"],
    ["cloud ✗", "Cloud said no", "cloud"],
    ["cloud ?", "Cloud didn't answer", "cloud"],
    ["cloud vision", "Cloud vision", "cloud"],
    ["audio · cloud", "Sound checked in the cloud", "cloud"],
  ] as const)("%s → %s", (badge, label, where) => {
    expect(whereBadge(badge)).toEqual({ label, where });
  });
});
