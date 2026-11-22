import { describe, expect, it, vi } from "vitest";
import type { AskOptions, TextAnswer } from "./assistant";
import { answerAsk, answerDigest } from "./answer";
import { compactLog } from "./compact";
import { demoEvents } from "./fixtures";

const NOW = Date.UTC(2026, 10, 21, 18, 0);
const log = compactLog(demoEvents(NOW), { now: NOW, timeZone: "UTC" });
const fall = log.lines.find((l) => l.ruleName === "Person fallen")!.n;

function fake(...replies: (string | Error)[]) {
  const ask = vi.fn(async (_p: string, _o?: AskOptions): Promise<TextAnswer> => {
    const r = replies.shift()!;
    if (r instanceof Error) throw r;
    return { text: r, source: _o?.forceCloud ? "cloud" : "device", latencyMs: 100, usage: { inputTokens: 10, outputTokens: 2 } };
  });
  return { ask };
}

describe("answerAsk", () => {
  it("a good pick is rendered from the data, one call", async () => {
    const a = fake(`{"answer":"events","lines":[${fall}]}`);
    const r = await answerAsk(a, log, "Was there a fall?", { now: NOW, timeZone: "UTC" });
    expect(r.text).toContain("Person fallen in the Hallway at 16:00");
    expect(r.source).toBe("device");
    expect(a.ask).toHaveBeenCalledTimes(1);
    expect(a.ask.mock.calls[0][1]?.json).toBeDefined();
  });

  it("a bad pick is retried once in the cloud with the same prompt", async () => {
    const a = fake('{"answer":"events","lines":[99]}', `{"answer":"events","lines":[${fall}]}`);
    const r = await answerAsk(a, log, "Was there a fall?", { now: NOW, timeZone: "UTC" });
    expect(a.ask).toHaveBeenCalledTimes(2);
    expect(a.ask.mock.calls[1][0]).toBe(a.ask.mock.calls[0][0]);
    expect(a.ask.mock.calls[1][1]?.forceCloud).toBe(true);
    expect(r).toMatchObject({ source: "cloud", latencyMs: 200, usage: { inputTokens: 20, outputTokens: 4 } });
    expect(r.text).toContain("Hallway");
  });

  it("two bad picks reject with a readable message", async () => {
    const a = fake("garbage", "[2]");
    await expect(answerAsk(a, log, "q", { now: NOW })).rejects.toThrow(/couldn't be read/);
  });

  it("an SDK error is not retried here", async () => {
    const a = fake(new Error("kErrorUnknown"));
    await expect(answerAsk(a, log, "q", { now: NOW })).rejects.toThrow("kErrorUnknown");
    expect(a.ask).toHaveBeenCalledTimes(1);
  });
});

describe("answerDigest", () => {
  it("renders totals and the picked lines", async () => {
    const a = fake(`{"answer":"events","lines":[${fall}]}`);
    const r = await answerDigest(a, log, { from: NOW - 6 * 3_600_000, now: NOW, timeZone: "UTC" });
    expect(r.text).toMatch(/^7 events while you were out/);
    expect(r.text).toContain("Hallway");
  });
});
