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

  describe("cooling (P57): a peek that records nothing", () => {
    it("is false before any event", () => {
      expect(new CooldownGate().cooling(rule, "camA", 0)).toBe(false);
    });

    it("is true inside the window and false from its end", () => {
      const gate = new CooldownGate();
      gate.allow(rule, "camA", 0);
      expect(gate.cooling(rule, "camA", 10_000)).toBe(true);
      expect(gate.cooling(rule, "camA", 29_999)).toBe(true);
      expect(gate.cooling(rule, "camA", 30_000)).toBe(false);
    });

    it("never changes what allow decides", () => {
      const gate = new CooldownGate();
      expect(gate.cooling(rule, "camA", 0)).toBe(false);
      expect(gate.allow(rule, "camA", 5_000)).toBe(true);
      gate.cooling(rule, "camA", 20_000);
      expect(gate.allow(rule, "camA", 35_000)).toBe(true);
    });

    it("is per source", () => {
      const gate = new CooldownGate();
      gate.allow(rule, "camA", 0);
      expect(gate.cooling(rule, "camB", 1_000)).toBe(false);
    });
  });
});
