import { beforeEach, describe, expect, it, vi } from "vitest";

const getGenerativeModel = vi.fn((_ai: unknown, params: unknown) => ({ params }));
vi.mock("firebase/ai", async (orig) => ({
  ...(await orig<typeof import("firebase/ai")>()),
  getGenerativeModel: (ai: unknown, params: unknown) => getGenerativeModel(ai, params),
}));

const { createTextAssistant, sourceOf } = await import("./assistant");
const { createTextTally } = await import("./tally");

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
    expect(params.onDeviceParams.createOptions.expectedInputs).toEqual([{ type: "text" }]);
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
