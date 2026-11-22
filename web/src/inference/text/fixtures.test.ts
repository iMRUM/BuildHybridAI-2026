import { describe, expect, it } from "vitest";
import { eventFromSpec } from "./fixtures";

describe("eventFromSpec", () => {
  it("builds an EventDoc at now - ago with a room-derived source id", () => {
    const now = Date.UTC(2026, 10, 21, 12);
    const e = eventFromSpec(now, {
      id: "x",
      ago: 3_600_000,
      ruleId: "r",
      ruleName: "Dog on sofa",
      ruleKind: "custom",
      severity: "info",
      modality: "visual",
      room: "Living room",
      sourceName: "Sofa cam",
      status: "confirmed",
      cloud: null,
      alertText: null,
      ack: null,
      escalated: false,
      unattended: null,
    });
    expect(e.createdAt?.toMillis()).toBe(now - 3_600_000);
    expect(e.sourceId).toBe("src-living-room");
  });
});
