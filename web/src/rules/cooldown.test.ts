import { describe, expect, it } from "vitest";
import { CooldownGate } from "./cooldown";

const rule = { id: "cat", cooldownSec: 30 };

describe("CooldownGate", () => {
  it("allows once, then blocks until the cooldown has passed", () => {
    const gate = new CooldownGate();
    expect(gate.allow(rule, "camA", 0)).toBe(true);
    expect(gate.allow(rule, "camA", 29_999)).toBe(false);
    expect(gate.allow(rule, "camA", 30_000)).toBe(true);
  });

  it("keeps a separate cooldown per source", () => {
    const gate = new CooldownGate();
    expect(gate.allow(rule, "camA", 0)).toBe(true);
    expect(gate.allow(rule, "camB", 1_000)).toBe(true);
  });

  it("does not restart the cooldown on a blocked attempt", () => {
    const gate = new CooldownGate();
    gate.allow(rule, "camA", 0);
    gate.allow(rule, "camA", 20_000);
    expect(gate.allow(rule, "camA", 30_000)).toBe(true);
  });

  it("always allows a zero cooldown", () => {
    const gate = new CooldownGate();
    expect(gate.allow({ id: "x", cooldownSec: 0 }, "camA", 0)).toBe(true);
    expect(gate.allow({ id: "x", cooldownSec: 0 }, "camA", 0)).toBe(true);
  });
});
