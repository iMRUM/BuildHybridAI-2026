import { describe, expect, it, vi } from "vitest";
import { createCheckinDispatcher } from "./dispatch";
import { checkinHandler } from "./nodeHandler";
import type { ConfirmedEvent } from "../inference/router/router";
import type { CheckinResult } from "../rules/model";
import type { PhoneTarget } from "../actions/runner";

const ev = (sourceId: string, ruleId = "person-fallen", eventId = "e1"): ConfirmedEvent =>
  ({ eventId, rule: { id: ruleId }, source: { id: sourceId }, at: 0 }) as unknown as ConfirmedEvent;

function setup(over: { run?: () => Promise<CheckinResult>; phones?: PhoneTarget[]; timeoutMs?: number } = {}) {
  const record = vi.fn(async (_id: string, _r: CheckinResult) => {});
  const run = vi.fn(over.run ?? (async () => ({ outcome: "ok" as const, transcript: "fine" })));
  const d = createCheckinDispatcher({
    run,
    phones: () => over.phones ?? [],
    hubSourceIds: () => ["cam"],
    record,
    timeoutMs: over.timeoutMs,
  });
  return { d, record, run };
}

describe("createCheckinDispatcher", () => {
  it("ignores events other than a fall", async () => {
    const { d, record, run } = setup();
    await d.handle(ev("cam", "fire-unattended"));
    expect(run).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();
  });

  it("runs on the hub for a hub source and records the result", async () => {
    const { d, record } = setup();
    await d.handle(ev("cam"));
    expect(record).toHaveBeenCalledWith("e1", { outcome: "ok", transcript: "fine" });
  });

  it("asks the phone that saw the fall and records its reply", async () => {
    const send = vi.fn(async () => ({ id: "x", type: "checkin", outcome: "needs-help", transcript: "help" }));
    const { d, record, run } = setup({ phones: [{ id: "pixel", name: "Pixel", send }] });
    await d.handle(ev("pixel"));
    expect(send).toHaveBeenCalledWith({ type: "check-in" }, { timeoutMs: 40_000 });
    expect(run).not.toHaveBeenCalled();
    expect(record).toHaveBeenCalledWith("e1", { outcome: "needs-help", transcript: "help" });
  });

  it("records no-answer when the phone errors, replies badly or is not connected", async () => {
    const bad = vi.fn(async () => ({ id: "x", type: "error", reason: "unknown command" }));
    const throws = vi.fn(async () => {
      throw new Error("channel closed");
    });
    const { d, record } = setup({
      phones: [
        { id: "a", name: "A", send: bad },
        { id: "b", name: "B", send: throws },
      ],
    });
    await d.handle(ev("a", "person-fallen", "e1"));
    await d.handle(ev("b", "person-fallen", "e2"));
    for (const id of ["e1", "e2"]) {
      expect(record).toHaveBeenCalledWith(id, expect.objectContaining({ outcome: "no-answer", transcript: "" }));
    }
  });

  it("records no-answer when the phone does not answer in time", async () => {
    vi.useFakeTimers();
    try {
      const send = vi.fn(() => new Promise<never>(() => {}));
      const { d, record } = setup({ phones: [{ id: "pixel", name: "Pixel", send }], timeoutMs: 40_000 });
      const p = d.handle(ev("pixel"));
      await vi.advanceTimersByTimeAsync(40_001);
      await p;
      expect(record).toHaveBeenCalledWith("e1", expect.objectContaining({ outcome: "no-answer", reason: expect.stringMatching(/timed out/) }));
    } finally {
      vi.useRealTimers();
    }
  });

  it("runs one check-in per device at a time; a second fall meanwhile is no-answer (busy)", async () => {
    let release!: (r: CheckinResult) => void;
    const { d, record, run } = setup({ run: () => new Promise((r) => (release = r)) });
    const first = d.handle(ev("cam", "person-fallen", "e1"));
    await d.handle(ev("cam", "person-fallen", "e2"));
    expect(record).toHaveBeenCalledWith("e2", expect.objectContaining({ outcome: "no-answer", reason: "busy" }));
    release({ outcome: "ok", transcript: "" });
    await first;
    expect(run).toHaveBeenCalledTimes(1);
    expect(record).toHaveBeenCalledWith("e1", { outcome: "ok", transcript: "" });
  });

  it("never throws when the write fails", async () => {
    const { d, record } = setup();
    record.mockRejectedValueOnce(new Error("permission-denied"));
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(d.handle(ev("cam"))).resolves.toBeUndefined();
    err.mockRestore();
  });
});

describe("sources with no speaker (review fix)", () => {
  it("records nothing for a source that is neither on the hub nor a phone (e.g. RTSP), so the normal sweep escalates", async () => {
    const { d, record, run } = setup();
    await d.handle(ev("rtsp-cam"));
    expect(run).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();
  });
});

describe("muting audio rules during a check-in", () => {
  it("shortens the mute to a short tail once the check-in ends", async () => {
    const mute = vi.fn();
    let t = 1_000;
    const d = createCheckinDispatcher({
      run: async () => {
        t = 6_000;
        return { outcome: "ok", transcript: "fine" };
      },
      phones: () => [],
      hubSourceIds: () => ["cam"],
      record: async () => {},
      mute,
      now: () => t,
    });
    await d.handle(ev("cam"));
    expect(mute).toHaveBeenLastCalledWith(["cam"], 6_000 + 2_000);
  });

  it("mutes the hub's sources while the hub asks, and the phone's source while a phone asks", async () => {
    const mute = vi.fn();
    const send = vi.fn(async () => ({ id: "x", type: "checkin", outcome: "ok", transcript: "" }));
    const d = createCheckinDispatcher({
      run: async () => ({ outcome: "ok", transcript: "" }),
      phones: () => [{ id: "pixel", name: "Pixel", send }],
      hubSourceIds: () => ["cam", "mic"],
      record: async () => {},
      mute,
      now: () => 1_000,
    });
    await d.handle(ev("cam"));
    expect(mute).toHaveBeenCalledWith(["cam", "mic"], 1_000 + 42_000);
    await d.handle(ev("pixel", "person-fallen", "e2"));
    expect(mute).toHaveBeenCalledWith(["pixel"], 1_000 + 42_000);
  });
});

describe("checkinHandler (phone node)", () => {
  it("runs the check-in and replies with its outcome and transcript", async () => {
    const h = checkinHandler(async () => ({ outcome: "no-answer", transcript: "", reason: "mic" }));
    await expect(h["check-in"]({ id: "1", type: "check-in" })).resolves.toEqual({
      type: "checkin",
      outcome: "no-answer",
      transcript: "",
    });
  });
});
