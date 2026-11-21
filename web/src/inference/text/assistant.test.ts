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
