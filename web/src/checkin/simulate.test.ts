import { describe, expect, it, vi } from "vitest";
import { simulateFall } from "./simulate";
import type { CheckinDispatcher } from "./dispatch";
import type { EventInput, Source } from "../rules/model";

const src: Source = { id: "cam", name: "Laptop cam", room: "Hallway", kind: "local", modalities: ["video", "audio"] };

describe("simulateFall (debug)", () => {
  it("writes a confirmed fall event that pushes and escalates, then runs the check-in on that source", async () => {
    const createEvent = vi.fn(async (_i: EventInput) => "e9");
    const handle = vi.fn(async () => {});
    const id = await simulateFall(src, { createEvent, checkin: { handle } as CheckinDispatcher, now: () => 7 });
    expect(id).toBe("e9");
    const input = createEvent.mock.calls[0][0];
    expect(input).toMatchObject({
      ruleId: "person-fallen",
      ruleName: "Person fallen",
      ruleKind: "builtin",
      severity: "critical",
      sourceId: "cam",
      room: "Hallway",
      status: "confirmed",
      actions: [{ type: "push" }, { type: "escalate" }],
      device: null,
      cloud: null,
    });
    expect(input.alertText).toMatch(/test/i);
    expect(handle).toHaveBeenCalledWith(
      expect.objectContaining({ eventId: "e9", rule: expect.objectContaining({ id: "person-fallen" }), source: src, at: 7 }),
    );
  });
});
