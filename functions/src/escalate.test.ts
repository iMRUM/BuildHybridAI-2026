import { describe, expect, it } from "vitest";
import { planSweep, type Due } from "./escalate.js";

const R = 1_000_000;
const d = (dueAt: number): Due => ({ hid: "h", eventId: String(dueAt), dueAt, afterSec: 60 });

describe("planSweep", () => {
  it("sends overdue events now", () => {
    expect(planSweep([d(999_000)], R).now).toHaveLength(1);
  });
  it("sends an event due exactly now", () => {
    expect(planSweep([d(1_000_000)], R).now).toHaveLength(1);
  });
  it("waits for events due within the next minute", () => {
    const p = planSweep([d(1_030_000)], R);
    expect(p.wait).toHaveLength(1);
    expect(p.now).toHaveLength(0);
  });
  it("drops events due a minute or more away", () => {
    expect(planSweep([d(1_060_000)], R)).toEqual({ now: [], wait: [], abandon: [] });
  });
  it("abandons events more than 10 min past due", () => {
    const p = planSweep([d(R - 600_001)], R);
    expect(p.abandon).toHaveLength(1);
    expect(p.now).toHaveLength(0);
  });
  it("still sends an event exactly 10 min past due", () => {
    expect(planSweep([d(R - 600_000)], R).now).toHaveLength(1);
  });
});
