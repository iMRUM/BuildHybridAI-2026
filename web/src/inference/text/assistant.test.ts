import { beforeEach, describe, expect, it, vi } from "vitest";

const getGenerativeModel = vi.fn((_ai: unknown, params: unknown) => ({ params }));
vi.mock("firebase/ai", async (orig) => ({
  ...(await orig<typeof import("firebase/ai")>()),
  getGenerativeModel: (ai: unknown, params: unknown) => getGenerativeModel(ai, params),
}));

const { createTextAssistant, sourceOf } = await import("./assistant");
const { createTextTally } = await import("./tally");
const { NANO_TEXT_OPTIONS } = await import("../nanoOptions");

const reply = (text: string, inferenceSource?: string) => async () => ({ response: { text: () => text, inferenceSource } });

function clock(...ts: number[]) {
  return () => ts.shift() ?? 0;
}

describe("sourceOf", () => {
  it("maps the SDK's inferenceSource", () => {
    expect(sourceOf("on_device", false)).toBe("device");
    expect(sourceOf("in_cloud", false)).toBe("cloud");
    expect(sourceOf(undefined, true)).toBe("cloud");
    expect(sourceOf(undefined, false)).toBe("unknown");
  });
});

describe("createTextAssistant", () => {
  beforeEach(() => getGenerativeModel.mockClear());

  it("returns text, source and latency, and counts it", async () => {
    const tally = createTextTally();
    const a = createTextAssistant({
      ai: {} as never,
      cloudModel: () => "m",
      forcedCloud: false,
      generate: reply("Hi", "on_device"),
      clock: clock(1000, 1250),
      tally,
    });
    await expect(a.ask("p")).resolves.toEqual({ text: "Hi", source: "device", latencyMs: 250 });
    expect(tally.get()).toEqual({ device: 1, cloud: 0 });
  });

  it("uses PREFER_ON_DEVICE with text-only on-device inputs", async () => {
    const a = createTextAssistant({ ai: {} as never, cloudModel: () => "cloud-x", forcedCloud: false, generate: reply("x", "in_cloud"), tally: createTextTally() });
    await a.ask("p");
    const params = getGenerativeModel.mock.calls[0][1] as {
      mode: string;
      onDeviceParams: { createOptions: { expectedInputs: unknown } };
      inCloudParams: { model: string };
    };
    expect(params.mode).toBe("prefer_on_device");
    // P94: English text in and out, as a copy (the SDK may fill fields in on its own object).
    expect(params.onDeviceParams.createOptions).toEqual(NANO_TEXT_OPTIONS);
    expect(params.onDeviceParams.createOptions).not.toBe(NANO_TEXT_OPTIONS);
    expect(params.inCloudParams.model).toBe("cloud-x");
    const raw = params as unknown as { onDeviceParams: { promptOptions?: unknown }; inCloudParams: { generationConfig: { responseMimeType?: string } } };
    expect(raw.onDeviceParams.promptOptions).toBeUndefined();
    expect(raw.inCloudParams.generationConfig.responseMimeType).toBeUndefined();
  });

  it("forceCloud runs that one call in the cloud and labels it cloud (P56)", async () => {
    const a = createTextAssistant({ ai: {} as never, cloudModel: () => "m", forcedCloud: false, generate: reply("x"), tally: createTextTally() });
    const r = await a.ask("p", { forceCloud: true });
    expect((getGenerativeModel.mock.calls[0][1] as { mode: string }).mode).toBe("only_in_cloud");
    expect(r.source).toBe("cloud");
    await a.ask("p");
    expect((getGenerativeModel.mock.calls[1][1] as { mode: string }).mode).toBe("prefer_on_device");
  });

  it("an uncounted ask records nothing until count() is called (final review)", async () => {
    const tally = createTextTally();
    const a = createTextAssistant({ ai: {} as never, cloudModel: () => "m", forcedCloud: false, generate: reply("x", "on_device"), tally });
    const r = await a.ask("p", { uncounted: true });
    expect(tally.get()).toEqual({ device: 0, cloud: 0 });
    a.count?.(r.source);
    expect(tally.get()).toEqual({ device: 1, cloud: 0 });
  });

  it("JSON mode sets the on-device response constraint and the cloud schema", async () => {
    const { Schema } = await import("firebase/ai");
    const cloud = Schema.object({ properties: { x: Schema.string() } });
    const a = createTextAssistant({ ai: {} as never, cloudModel: () => "m", forcedCloud: false, generate: reply("{}", "on_device"), tally: createTextTally() });
    await a.ask("p", { json: { device: { type: "object" }, cloud } });
    const params = getGenerativeModel.mock.calls[0][1] as {
      onDeviceParams: { promptOptions: { responseConstraint: unknown } };
      inCloudParams: { generationConfig: { responseMimeType: string; responseSchema: unknown; temperature: number } };
    };
    expect(params.onDeviceParams.promptOptions.responseConstraint).toEqual({ type: "object" });
    expect(params.inCloudParams.generationConfig.responseMimeType).toBe("application/json");
    expect(params.inCloudParams.generationConfig.responseSchema).toBe(cloud);
    expect(params.inCloudParams.generationConfig.temperature).toBe(0.2);
  });

  it("?nano=off forces ONLY_IN_CLOUD and labels cloud", async () => {
    const a = createTextAssistant({ ai: {} as never, cloudModel: () => "m", forcedCloud: true, generate: reply("x"), tally: createTextTally() });
    const r = await a.ask("p");
    expect((getGenerativeModel.mock.calls[0][1] as { mode: string }).mode).toBe("only_in_cloud");
    expect(r.source).toBe("cloud");
  });

  it("a failed call rejects and is not counted", async () => {
    const tally = createTextTally();
    const a = createTextAssistant({
      ai: {} as never,
      cloudModel: () => "m",
      forcedCloud: false,
      generate: async () => {
        throw new Error("offline");
      },
      tally,
    });
    await expect(a.ask("p")).rejects.toThrow("offline");
    expect(tally.get()).toEqual({ device: 0, cloud: 0 });
  });
});

const { resetCost, costEntries } = await import("../cost/ledger");
const { CapReachedError, DEFAULT_CAP_LIMITS, setCapLimits } = await import("../router/cap");

describe("daily cloud cap and cost ledger (P50)", () => {
  function fakeCaps(allowed: boolean) {
    return { canCall: vi.fn(() => allowed), countCall: vi.fn() };
  }
  const modeOf = () => (getGenerativeModel.mock.calls[0][1] as { mode: string }).mode;

  beforeEach(() => {
    getGenerativeModel.mockClear();
    resetCost();
  });

  it("under the cap uses PREFER_ON_DEVICE and counts a cloud answer", async () => {
    const caps = fakeCaps(true);
    const a = createTextAssistant({ ai: {} as never, cloudModel: () => "m", forcedCloud: false, generate: reply("x", "in_cloud"), tally: createTextTally(), caps });
    await a.ask("p");
    expect(modeOf()).toBe("prefer_on_device");
    expect(caps.countCall).toHaveBeenCalledTimes(1);
  });

  it("a device answer is not counted", async () => {
    const caps = fakeCaps(true);
    const a = createTextAssistant({ ai: {} as never, cloudModel: () => "m", forcedCloud: false, generate: reply("x", "on_device"), tally: createTextTally(), caps });
    await a.ask("p");
    expect(caps.countCall).not.toHaveBeenCalled();
  });

  it("at the cap a Nano hub goes device-only and still answers", async () => {
    const caps = fakeCaps(false);
    const a = createTextAssistant({ ai: {} as never, cloudModel: () => "m", forcedCloud: false, generate: reply("x", "on_device"), tally: createTextTally(), caps });
    await expect(a.ask("p")).resolves.toMatchObject({ text: "x", source: "device" });
    expect(modeOf()).toBe("only_on_device");
  });

  it("at the cap on a hub without Nano (no nano=off) the user sees CapReachedError, not the SDK error", async () => {
    const generate = vi.fn(async () => {
      throw new Error("Inference mode is ONLY_ON_DEVICE, but an on-device model is not available.");
    });
    const a = createTextAssistant({ ai: {} as never, cloudModel: () => "m", forcedCloud: false, generate, tally: createTextTally(), caps: fakeCaps(false) });
    await expect(a.ask("p")).rejects.toBeInstanceOf(CapReachedError);
  });

  it("at the cap the error is the limit kind (P58)", async () => {
    const a = createTextAssistant({ ai: {} as never, cloudModel: () => "m", forcedCloud: true, generate: vi.fn(reply("x")), tally: createTextTally(), caps: fakeCaps(false) });
    await expect(a.ask("p")).rejects.toMatchObject({ kind: "limit" });
  });

  it("with cloud_enabled=false a forced-cloud hub throws CapReachedError kind paused (P58)", async () => {
    setCapLimits({ ...DEFAULT_CAP_LIMITS, enabled: false });
    try {
      const a = createTextAssistant({ ai: {} as never, cloudModel: () => "m", forcedCloud: true, generate: vi.fn(reply("x")), tally: createTextTally(), caps: fakeCaps(false) });
      await expect(a.ask("p")).rejects.toMatchObject({ kind: "paused", message: "Cloud AI is paused by the owner." });
    } finally {
      setCapLimits(DEFAULT_CAP_LIMITS);
    }
  });

  it("with cloud_enabled=false and no Nano the SDK error becomes the paused message (P58)", async () => {
    setCapLimits({ ...DEFAULT_CAP_LIMITS, enabled: false });
    try {
      const generate = vi.fn(async () => {
        throw new Error("Inference mode is ONLY_ON_DEVICE, but an on-device model is not available.");
      });
      const a = createTextAssistant({ ai: {} as never, cloudModel: () => "m", forcedCloud: false, generate, tally: createTextTally(), caps: fakeCaps(false) });
      await expect(a.ask("p")).rejects.toMatchObject({ kind: "paused" });
    } finally {
      setCapLimits(DEFAULT_CAP_LIMITS);
    }
  });

  it("under the cap a model error is passed on unchanged", async () => {
    const generate = vi.fn(async () => {
      throw new Error("offline");
    });
    const a = createTextAssistant({ ai: {} as never, cloudModel: () => "m", forcedCloud: false, generate, tally: createTextTally(), caps: fakeCaps(true) });
    await expect(a.ask("p")).rejects.toThrow("offline");
  });

  it("at the cap with nano=off throws CapReachedError without calling the model", async () => {
    const generate = vi.fn(reply("x"));
    const a = createTextAssistant({ ai: {} as never, cloudModel: () => "m", forcedCloud: true, generate, tally: createTextTally(), caps: fakeCaps(false) });
    await expect(a.ask("p")).rejects.toBeInstanceOf(CapReachedError);
    expect(generate).not.toHaveBeenCalled();
  });

  it("at the cap a forced cloud retry (P56) throws CapReachedError without calling the model", async () => {
    const generate = vi.fn(reply("x"));
    const a = createTextAssistant({ ai: {} as never, cloudModel: () => "m", forcedCloud: false, generate, tally: createTextTally(), caps: fakeCaps(false) });
    await expect(a.ask("p", { forceCloud: true })).rejects.toBeInstanceOf(CapReachedError);
    expect(generate).not.toHaveBeenCalled();
  });

  it("an uncounted call still counts against the cap (P56 + P50)", async () => {
    const caps = fakeCaps(true);
    const a = createTextAssistant({ ai: {} as never, cloudModel: () => "m", forcedCloud: false, generate: reply("x", "in_cloud"), tally: createTextTally(), caps });
    await a.ask("p", { uncounted: true });
    expect(caps.countCall).toHaveBeenCalledTimes(1);
  });

  it("records the call in the ledger with its kind and tokens", async () => {
    const generate = async () => ({
      response: { text: () => "x", inferenceSource: "in_cloud", usageMetadata: { promptTokenCount: 120, candidatesTokenCount: 30 } },
    });
    const a = createTextAssistant({ ai: {} as never, cloudModel: () => "gemini-3.5-flash-lite", forcedCloud: false, generate, tally: createTextTally(), caps: fakeCaps(true) });
    await a.ask("p", { kind: "ask" });
    expect(costEntries(Date.now())).toEqual([
      expect.objectContaining({ kind: "ask", model: "gemini-3.5-flash-lite", where: "cloud", inputTokens: 120, outputTokens: 30 }),
    ]);
  });

  it("a device answer is recorded at no cost", async () => {
    const a = createTextAssistant({ ai: {} as never, cloudModel: () => "m", forcedCloud: false, generate: reply("x", "on_device"), tally: createTextTally(), caps: fakeCaps(true) });
    await a.ask("p", { kind: "digest" });
    expect(costEntries(Date.now())).toEqual([expect.objectContaining({ kind: "digest", model: "nano", where: "device", usd: 0 })]);
  });
});

describe("createTextAssistant eval options (P48)", () => {
  beforeEach(() => getGenerativeModel.mockClear());
  const modeOf = () => (getGenerativeModel.mock.calls[0][1] as { mode: string }).mode;
  const withUsage = (usageMetadata?: object) => async () => ({ response: { text: () => "x", usageMetadata } });

  it("mode device uses ONLY_ON_DEVICE and labels device", async () => {
    const a = createTextAssistant({ ai: {} as never, cloudModel: () => "m", forcedCloud: false, mode: "device", generate: reply("x"), tally: createTextTally() });
    const r = await a.ask("p");
    expect(modeOf()).toBe("only_on_device");
    expect(r.source).toBe("device");
  });

  it("mode cloud uses ONLY_IN_CLOUD", async () => {
    const a = createTextAssistant({ ai: {} as never, cloudModel: () => "m", forcedCloud: false, mode: "cloud", generate: reply("x"), tally: createTextTally() });
    const r = await a.ask("p");
    expect(modeOf()).toBe("only_in_cloud");
    expect(r.source).toBe("cloud");
  });

  it("temperature override reaches the cloud config", async () => {
    const a = createTextAssistant({ ai: {} as never, cloudModel: () => "m", forcedCloud: true, temperature: 0, generate: reply("x"), tally: createTextTally() });
    await a.ask("p");
    const p = getGenerativeModel.mock.calls[0][1] as { inCloudParams: { generationConfig: { temperature: number } } };
    expect(p.inCloudParams.generationConfig.temperature).toBe(0);
  });

  it("returns usage from usageMetadata incl. thoughts", async () => {
    const a = createTextAssistant({
      ai: {} as never,
      cloudModel: () => "m",
      forcedCloud: true,
      generate: withUsage({ promptTokenCount: 100, candidatesTokenCount: 20, thoughtsTokenCount: 5 }),
      tally: createTextTally(),
    });
    expect((await a.ask("p")).usage).toEqual({ inputTokens: 100, outputTokens: 25 });
  });

  it("usage is undefined without usageMetadata", async () => {
    const a = createTextAssistant({ ai: {} as never, cloudModel: () => "m", forcedCloud: true, generate: withUsage(), tally: createTextTally() });
    expect((await a.ask("p")).usage).toBeUndefined();
  });
});
