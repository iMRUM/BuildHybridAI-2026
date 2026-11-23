import { afterEach, describe, expect, it, vi } from "vitest";
import { AIError, ThinkingLevel } from "firebase/ai";
import { BUILTINS } from "../../rules/builtins";
import type { Rule } from "../../rules/model";
import type { CloudConfig } from "./config";
import type { Frame, VisualInput } from "./types";
import { BOX_PROMPT } from "./boxes";
import { CLOUD_PROMPTS } from "./prompts";
import { classifyError, cloudFramesFor, costKindOf, createCloudVerifier, thinkingLevelFor, withThinkingFallback, type ModelCall } from "./verifier";

const rule = (id: string): Rule => BUILTINS.find((b) => b.id === id)!;
const config: CloudConfig = { modelName: "test-model", promptVersion: 1, source: "default" };
const frame = (atMs: number): Frame => ({ mimeType: "image/jpeg", data: `F${atMs}`, atMs });
const visual = (frames: Frame[]): VisualInput => ({
  rule: rule("unattended-fire"),
  frames,
  device: null,
  room: "Kitchen",
  sourceName: "Cam",
  unattended: true,
});
const reply = (o: Record<string, unknown> = {}) =>
  JSON.stringify({ match: true, confidence: 0.9, alertText: "Fire in the Kitchen.", note: "flame", ...o });
const usage = { inputTokens: 1000, outputTokens: 50 };
const fake = (impl: ModelCall) => vi.fn(impl);

afterEach(() => vi.useRealTimers());

describe("verifyVisual", () => {
  it("returns an ok result with config metadata and usage", async () => {
    const call = fake(async () => ({ text: reply(), usage }));
    const r = await createCloudVerifier({ call, config }).verifyVisual(visual([frame(0), frame(500), frame(1000), frame(1500)]));
    expect(r).toMatchObject({ ok: true, ruleId: "unattended-fire", match: true, model: "test-model", promptVersion: 1, usage });
    expect(call.mock.calls[0][0].parts).toHaveLength(1); // P46: fire sends the newest frame only
    expect(call.mock.calls[0][0].model).toBe("test-model");
  });

  it("keeps the 5 most recent frames in time order for a fall", async () => {
    const call = fake(async () => ({ text: reply(), usage: null }));
    await createCloudVerifier({ call, config }).verifyVisual({ ...visual([700, 100, 600, 200, 500, 300, 400].map(frame)), rule: rule("person-fallen") });
    expect(call.mock.calls[0][0].parts.map((p) => p.inlineData.data)).toEqual(["F300", "F400", "F500", "F600", "F700"]);
  });

  it("throws on zero frames without calling the model", async () => {
    const call = fake(async () => ({ text: reply(), usage: null }));
    await expect(createCloudVerifier({ call, config }).verifyVisual(visual([]))).rejects.toThrow(RangeError);
    expect(call).not.toHaveBeenCalled();
  });

  it("maps HTTP 429 to quota", async () => {
    const call = fake(async () => {
      throw new AIError("fetch-error", "Too many requests", { status: 429 });
    });
    const r = await createCloudVerifier({ call, config }).verifyVisual(visual([frame(0)]));
    expect(r).toMatchObject({ ok: false, reason: "quota" });
  });

  it("maps an App Check failure to unavailable", async () => {
    const call = fake(async () => {
      throw new Error("AI: Firebase App Check token is invalid (HTTP 403)");
    });
    expect(await createCloudVerifier({ call, config }).verifyVisual(visual([frame(0)]))).toMatchObject({
      ok: false,
      reason: "unavailable",
    });
  });

  it("maps a non-JSON reply to invalid_response", async () => {
    const call = fake(async () => ({ text: "not json", usage }));
    const r = await createCloudVerifier({ call, config }).verifyVisual(visual([frame(0)]));
    expect(r).toMatchObject({ ok: false, reason: "invalid_response", usage });
  });

  it("sends today's prompt and schema without the box option (P72)", async () => {
    const call = fake(async () => ({ text: reply(), usage }));
    const input = visual([frame(0)]);
    const r = await createCloudVerifier({ call, config }).verifyVisual(input);
    expect(call.mock.calls[0][0].prompt).toBe(CLOUD_PROMPTS[1].visual(input));
    expect(call.mock.calls[0][0].prompt).not.toContain(BOX_PROMPT);
    expect(JSON.stringify(call.mock.calls[0][0].schema)).not.toContain("box_2d");
    expect(r).not.toHaveProperty("boxes");
  });

  it("asks for and returns boxes with the box option (P72)", async () => {
    const box = { label: "flame", box_2d: [100, 100, 300, 300] };
    const call = fake(async () => ({ text: reply({ boxes: [box], people: [] }), usage }));
    const r = await createCloudVerifier({ call, config }).verifyVisual(visual([frame(0)]), { boxes: true });
    expect(call.mock.calls[0][0].prompt.endsWith(BOX_PROMPT)).toBe(true);
    expect(JSON.stringify(call.mock.calls[0][0].schema)).toContain("box_2d");
    expect(r).toMatchObject({ ok: true, boxes: [{ label: "flame", box: [100, 100, 300, 300], kind: "rule", ruleId: "unattended-fire" }] });
  });

  it("resolves with timeout when the call hangs", async () => {
    vi.useFakeTimers();
    const call = fake(() => new Promise(() => {}));
    const p = createCloudVerifier({ call, config, timeoutMs: 15000 }).verifyVisual(visual([frame(0)]));
    await vi.advanceTimersByTimeAsync(15000);
    expect(await p).toMatchObject({ ok: false, reason: "timeout" });
  });
});

describe("classifyAudio", () => {
  const clip = { mimeType: "audio/webm", data: "AUD", durationMs: 5000 };
  const rules = [rule("smoke-alarm"), rule("baby-crying")];
  const input = { rules, clip, room: "Hall", sourceName: "Mic" };

  it("makes one call and returns results in input order, missing rules invalid", async () => {
    const call = fake(async () => ({
      text: JSON.stringify({ results: [{ ruleId: "smoke-alarm", match: true, confidence: 0.95, alertText: "Smoke alarm in the Hall.", note: "beeps" }] }),
      usage,
    }));
    const rs = await createCloudVerifier({ call, config }).classifyAudio(input);
    expect(call).toHaveBeenCalledTimes(1);
    expect(call.mock.calls[0][0].parts[0].inlineData).toEqual({ mimeType: "audio/webm", data: "AUD" });
    expect(rs.map((r) => [r.ruleId, r.ok])).toEqual([
      ["smoke-alarm", true],
      ["baby-crying", false],
    ]);
    expect(rs[1]).toMatchObject({ reason: "invalid_response" });
    expect(rs[0].usage).toEqual(usage);
    expect(rs[1].usage).toBeNull();
  });

  it("gives every rule the failure reason when the call fails", async () => {
    const call = fake(async () => {
      throw new AIError("fetch-error", "quota", { status: 429 });
    });
    const rs = await createCloudVerifier({ call, config }).classifyAudio(input);
    expect(rs.map((r) => (r.ok ? "ok" : r.reason))).toEqual(["quota", "quota"]);
  });

  it("strips the codec suffix from a MediaRecorder MIME type", async () => {
    const call = fake(async () => ({ text: JSON.stringify({ results: [] }), usage: null }));
    await createCloudVerifier({ call, config }).classifyAudio({ ...input, clip: { ...clip, mimeType: "audio/webm;codecs=opus" } });
    expect(call.mock.calls[0][0].parts[0].inlineData.mimeType).toBe("audio/webm");
  });

  it("throws on an empty rule list", async () => {
    const call = fake(async () => ({ text: "{}", usage: null }));
    await expect(createCloudVerifier({ call, config }).classifyAudio({ ...input, rules: [] })).rejects.toThrow(RangeError);
  });
});

describe("thinking level", () => {
  it("uses MINIMAL only for flash-lite models", () => {
    expect(thinkingLevelFor("gemini-3.5-flash-lite")).toBe(ThinkingLevel.MINIMAL);
    expect(thinkingLevelFor("gemini-3.8-flash")).toBe(ThinkingLevel.LOW);
  });

  it("retries once without a thinking level when the model rejects it", async () => {
    const seen: (string | undefined)[] = [];
    const out = await withThinkingFallback("gemini-3.8-flash", async (level) => {
      seen.push(level);
      if (level) throw new AIError("fetch-error", "[400 ] Thinking level LOW is not supported for this model.");
      return "ok";
    });
    expect(out).toBe("ok");
    expect(seen).toEqual([ThinkingLevel.LOW, undefined]);
  });

  it("does not retry other errors", async () => {
    let calls = 0;
    await expect(
      withThinkingFallback("gemini-3.8-flash", async () => {
        calls++;
        throw new AIError("fetch-error", "quota", { status: 429 });
      }),
    ).rejects.toThrow("quota");
    expect(calls).toBe(1);
  });
});

describe("classifyError", () => {
  it("recognises timeouts", () => {
    expect(classifyError(new Error("Request timeout")).reason).toBe("timeout");
  });
  it("treats parse failures as invalid_response", () => {
    expect(classifyError(new AIError("parse-failed", "bad")).reason).toBe("invalid_response");
  });
});

describe("thinking override (P46)", () => {
  it("maps each mode to a level; off sends none", () => {
    expect(thinkingLevelFor("gemini-3.5-flash-lite", "auto")).toBe(ThinkingLevel.MINIMAL);
    expect(thinkingLevelFor("gemini-3.5-flash-lite", "off")).toBeUndefined();
    expect(thinkingLevelFor("gemini-3.5-flash-lite", "low")).toBe(ThinkingLevel.LOW);
    expect(thinkingLevelFor("gemini-3.8-flash", "minimal")).toBe(ThinkingLevel.MINIMAL);
  });

  it("passes the verifier's thinking mode to every call", async () => {
    const call = fake(async () => ({ text: reply(), usage }));
    await createCloudVerifier({ call, config, thinking: "off" }).verifyVisual(visual([frame(0)]));
    expect(call.mock.calls[0][0].thinking).toBe("off");
  });

  it("leaves thinking unset by default", async () => {
    const call = fake(async () => ({ text: reply(), usage }));
    await createCloudVerifier({ call, config }).verifyVisual(visual([frame(0)]));
    expect(call.mock.calls[0][0].thinking).toBeUndefined();
  });

  it("prompt v6 asks for a sound source in the audio schema", async () => {
    const call = fake(async () => ({ text: JSON.stringify({ source: "beeping", results: [] }), usage }));
    await createCloudVerifier({ call, config: { ...config, promptVersion: 6 } }).classifyAudio({
      rules: [rule("smoke-alarm")],
      clip: { mimeType: "audio/wav", data: "A", durationMs: 5000 },
      room: "Kitchen",
      sourceName: "Mic",
    });
    const schema = JSON.parse(JSON.stringify(call.mock.calls[0][0].schema));
    expect(schema.properties.source).toBeDefined();
  });
});

describe("cloudFramesFor (P46)", () => {
  it("sends one frame for fire and stove, five for falls and custom rules", () => {
    expect(cloudFramesFor("unattended-fire")).toBe(1);
    expect(cloudFramesFor("fire-attended")).toBe(1);
    expect(cloudFramesFor("stove-left-on")).toBe(1);
    expect(cloudFramesFor("person-fallen")).toBe(5);
    expect(cloudFramesFor("custom-cat-counter")).toBe(5);
  });

  it("verifyVisual sends only the newest frame for fire", async () => {
    const call = fake(async () => ({ text: reply(), usage: null }));
    await createCloudVerifier({ call, config }).verifyVisual(visual([300, 100, 200].map(frame)));
    expect(call.mock.calls[0][0].parts.map((p) => p.inlineData.data)).toEqual(["F300"]);
  });
});

describe("costKindOf (P50)", () => {
  it("names the call by its first part media type", () => {
    expect(costKindOf([{ inlineData: { mimeType: "image/jpeg", data: "" } }])).toBe("visual");
    expect(costKindOf([{ inlineData: { mimeType: "audio/webm", data: "" } }])).toBe("audio");
    expect(costKindOf([])).toBe("text");
  });
});
