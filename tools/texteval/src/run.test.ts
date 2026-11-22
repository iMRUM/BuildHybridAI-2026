import { describe, expect, it } from "vitest";
import type { TextAnswer, TextAssistant } from "../../../web/src/inference/text/assistant";
import { NOW_MS, type Home, type LogCase, type RuleCase } from "./cases";
import { costUsd } from "./pricing";
import { cloudAllowed, estimateRun, QUOTA_END_MS, runCase } from "./run";

const home: Home = { id: "default", sources: [{ id: "lr", name: "Sofa cam", room: "Living room", kind: "local", modalities: ["video"] }] };
const sofa: RuleCase = { id: "r01", tag: "t", sentence: "tell me if the dog gets on the sofa", home: "default", expect: { ok: true, modality: "visual", rooms: ["Living room"], actionsInclude: ["push"] } };
const draft = JSON.stringify({ understood: true, detect: "A dog on the sofa", modality: "visual", rooms: ["Living room"], severity: "info", actions: [{ type: "push" }], cooldownSec: 30 });
const fall: LogCase = {
  id: "a02",
  kind: "ask",
  question: "Was there a fall?",
  events: [{ room: "Hallway", agoMin: 120, ruleName: "Person fallen", severity: "critical", modality: "visual", status: "confirmed", ack: "seen" }],
  expect: { mention: [["yes"], ["hallway"]], notMention: [], dontKnow: false, facts: "One fall in the Hallway." },
};

type Seen = { prompt: string; json: boolean };
function fake(reply: (prompt: string) => Promise<Partial<TextAnswer>> | Partial<TextAnswer>, seen: Seen[] = []): TextAssistant {
  return {
    async ask(prompt, opts) {
      seen.push({ prompt, json: !!opts?.json });
      const r = await reply(prompt);
      return { text: "", source: "cloud", latencyMs: 5, ...r };
    },
  };
}

describe("cloudAllowed", () => {
  it("allows the quota project until the cut-off", () => {
    expect(cloudAllowed("quota", QUOTA_END_MS - 1, false).ok).toBe(true);
    expect(cloudAllowed("quota", QUOTA_END_MS + 1, false).ok).toBe(false);
  });
  it("the main project needs the box ticked", () => {
    expect(cloudAllowed("main", NOW_MS, false).ok).toBe(false);
    expect(cloudAllowed("main", NOW_MS, true).ok).toBe(true);
  });
  it("cut-off is Mon 2026-11-23 23:59 PT", () => {
    expect(new Date(QUOTA_END_MS).toISOString()).toBe("2026-11-24T07:59:00.000Z");
  });
});

describe("runCase", () => {
  it("grades a rule reply with JSON mode and prices it from usage", async () => {
    const seen: Seen[] = [];
    const usage = { inputTokens: 900, outputTokens: 100 };
    const r = await runCase(fake(() => ({ text: draft, usage }), seen), "gemini-3.5-flash-lite", { suite: "rules", c: sofa, home }, { now: NOW_MS, priceModel: "gemini-3.5-flash-lite" });
    expect(r.pass).toBe(true);
    expect(seen[0].json).toBe(true);
    expect(seen[0].prompt).toContain("tell me if the dog gets on the sofa");
    expect(seen[0].prompt).toContain("- Living room");
    expect(r.costUsd).toBeCloseTo(costUsd(usage, "gemini-3.5-flash-lite"));
  });

  it("Nano has no price", async () => {
    const r = await runCase(fake(() => ({ text: draft, usage: { inputTokens: 1, outputTokens: 1 } })), "nano", { suite: "rules", c: sofa, home }, { now: NOW_MS });
    expect(r.costUsd).toBeNull();
  });

  it("an assistant error becomes a failed result, not a throw", async () => {
    const r = await runCase(fake(() => Promise.reject(new Error("Nano unavailable"))), "nano", { suite: "rules", c: sofa, home }, { now: NOW_MS });
    expect(r).toMatchObject({ pass: false, error: "Nano unavailable" });
  });

  it("retries a rate-limited call (HTTP 429) and then grades it", async () => {
    let calls = 0;
    const a = fake(() => (++calls < 3 ? Promise.reject(new Error("AppCheck: HTTP status: 429.")) : { text: draft }));
    const r = await runCase(a, "m", { suite: "rules", c: sofa, home }, { now: NOW_MS, retryDelaysMs: [0, 0, 0] });
    expect(calls).toBe(3);
    expect(r.pass).toBe(true);
  });

  it("gives up after the last retry and does not retry other errors", async () => {
    let calls = 0;
    const limited = fake(() => (calls++, Promise.reject(new Error("HTTP status: 429"))));
    const r = await runCase(limited, "m", { suite: "rules", c: sofa, home }, { now: NOW_MS, retryDelaysMs: [0, 0] });
    expect(calls).toBe(3);
    expect(r.error).toMatch(/429/);
    let other = 0;
    await runCase(fake(() => (other++, Promise.reject(new Error("Nano unavailable")))), "nano", { suite: "rules", c: sofa, home }, { now: NOW_MS, retryDelaysMs: [0, 0] });
    expect(other).toBe(1);
  });

  it("retries a rate-limited judge call too", async () => {
    let calls = 0;
    const judge = fake(() => (++calls < 2 ? Promise.reject(new Error("429 Too Many Requests")) : { text: '{"faithful":5,"complete":5,"issue":""}' }));
    const r = await runCase(fake(() => ({ text: "Yes, in the Hallway." })), "m", { suite: "logs", c: fall }, { now: NOW_MS, judge, retryDelaysMs: [0] });
    expect(r.pass).toBe(true);
  });

  it("a call that never answers times out", async () => {
    const r = await runCase(fake(() => new Promise(() => {})), "nano", { suite: "rules", c: sofa, home }, { now: NOW_MS, timeoutMs: 10 });
    expect(r.pass).toBe(false);
    expect(r.error).toMatch(/timeout/);
  });

  it("an Ask case uses the app's prompt over the compact log in UTC and asks the judge", async () => {
    const seen: Seen[] = [];
    const judgeSeen: Seen[] = [];
    const judge = fake(() => ({ text: '{"faithful":5,"complete":5,"issue":""}', usage: { inputTokens: 1000, outputTokens: 50 } }), judgeSeen);
    const r = await runCase(fake(() => ({ text: "Yes, someone fell in the Hallway at 16:00." }), seen), "m", { suite: "logs", c: fall }, { now: NOW_MS, judge, judgePriceModel: "gemini-3.8-flash" });
    expect(seen[0].prompt).toContain("<question>Was there a fall?</question>");
    expect(seen[0].prompt).toContain("16:00 · Hallway");
    expect(judgeSeen[0].json).toBe(true);
    expect(judgeSeen[0].prompt).toContain("Yes, someone fell in the Hallway at 16:00.");
    expect(r.pass).toBe(true);
    expect(r.judgeCostUsd).toBeGreaterThan(0);
  });

  it("grades a log answer as the app shows it (tidied)", async () => {
    const r = await runCase(fake(() => ({ text: "Good evening. Yes, someone fell in the Hallway. The log covers the last 24 hours." })), "m", { suite: "logs", c: fall }, { now: NOW_MS });
    expect(r.answer).toBe("Yes, someone fell in the Hallway.");
    expect(r.pass).toBe(true);
  });

  it("a garbage judge reply fails the case and says so", async () => {
    const judge = fake(() => ({ text: "garbage" }));
    const r = await runCase(fake(() => ({ text: "Yes, in the Hallway." })), "m", { suite: "logs", c: fall }, { now: NOW_MS, judge });
    expect(r.pass).toBe(false);
    expect(r.error).toMatch(/judge/);
  });

  it("a judge that scores low fails a case whose checks pass", async () => {
    const judge = fake(() => ({ text: '{"faithful":2,"complete":5,"issue":"invents a fire"}' }));
    const r = await runCase(fake(() => ({ text: "Yes, in the Hallway." })), "m", { suite: "logs", c: fall }, { now: NOW_MS, judge });
    expect(r.pass).toBe(false);
    expect(r.error).toBeUndefined();
  });

  it("the judge is not asked when the fixed checks already fail", async () => {
    const judgeSeen: Seen[] = [];
    const judge = fake(() => ({ text: '{"faithful":5,"complete":5,"issue":""}' }), judgeSeen);
    const r = await runCase(fake(() => ({ text: "Nothing happened." })), "m", { suite: "logs", c: fall }, { now: NOW_MS, judge });
    expect(r.pass).toBe(false);
    expect(judgeSeen).toHaveLength(0);
  });
});

describe("estimateRun", () => {
  it("counts answer calls per target and judge calls for log cases on every target", () => {
    const e = estimateRun([{ name: "nano", model: null }, { name: "m", model: "gemini-3.5-flash-lite" }], { rules: 40, logs: 20 }, { repeats: 1, judge: true });
    expect(e.calls).toBe(2 * 60 + 2 * 20);
    expect(e.usd).toBeGreaterThan(0);
  });
});
