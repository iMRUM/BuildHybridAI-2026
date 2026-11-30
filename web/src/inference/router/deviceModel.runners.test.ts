import { describe, expect, it, vi } from "vitest";

const getGenerativeModel = vi.fn((_ai: unknown, params: unknown) => ({
  params,
  generateContent: vi.fn(async () => ({ response: { text: () => "{}" } })),
}));
vi.mock("firebase/ai", async (orig) => ({
  ...(await orig<typeof import("firebase/ai")>()),
  getGenerativeModel: (ai: unknown, params: unknown) => getGenerativeModel(ai, params),
}));

const { onDeviceRunner, onDeviceSceneRunner } = await import("./deviceModel");
const { NANO_VISION_OPTIONS } = await import("../nanoOptions");
const { DEVICE_JSON_SCHEMA } = await import("./devicePrompt");

describe("on-device runners (P94)", () => {
  it("runners build English on-device models", () => {
    onDeviceRunner({} as never);
    onDeviceSceneRunner({} as never);
    expect(getGenerativeModel).toHaveBeenCalledTimes(2);
    for (const [, params] of getGenerativeModel.mock.calls) {
      const p = params as { mode: string; onDeviceParams: { createOptions: unknown } };
      expect(p.mode).toBe("only_on_device");
      expect(p.onDeviceParams.createOptions).toEqual(NANO_VISION_OPTIONS);
      expect(p.onDeviceParams.createOptions).not.toBe(NANO_VISION_OPTIONS);
    }
  });
});

describe("onDeviceRunner per question count (P101)", () => {
  type M = { params: { onDeviceParams: { promptOptions: { responseConstraint: { properties: { answers: { maxItems?: number } } } } } }; generateContent: ReturnType<typeof vi.fn> };
  const models = () => getGenerativeModel.mock.results.map((r) => r.value as M);
  const args = (questions?: number) => ({ prompt: "p", jpeg: new Blob(["x"], { type: "image/jpeg" }), timeoutMs: 1000, ...(questions === undefined ? {} : { questions }) });

  it("uses a model whose constraint has the call's count", async () => {
    getGenerativeModel.mockClear();
    const run = onDeviceRunner({} as never);
    await run(args(2));
    await run(args(3));
    await run(args(2));
    const ms = models();
    expect(ms).toHaveLength(3);
    const used = ms.filter((m) => m.generateContent.mock.calls.length > 0);
    expect(used.map((m) => [m.params.onDeviceParams.promptOptions.responseConstraint.properties.answers.maxItems, m.generateContent.mock.calls.length])).toEqual([
      [2, 2],
      [3, 1],
    ]);
  });

  it("without a count uses the uncounted model", async () => {
    getGenerativeModel.mockClear();
    const run = onDeviceRunner({} as never);
    await run(args());
    await run(args(0));
    const ms = models();
    expect(ms).toHaveLength(1);
    expect(ms[0].generateContent).toHaveBeenCalledTimes(2);
    expect(ms[0].params.onDeviceParams.promptOptions.responseConstraint).toBe(DEVICE_JSON_SCHEMA);
  });
});
