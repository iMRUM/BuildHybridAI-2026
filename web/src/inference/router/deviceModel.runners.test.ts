import { describe, expect, it, vi } from "vitest";

const getGenerativeModel = vi.fn((_ai: unknown, params: unknown) => ({ params }));
vi.mock("firebase/ai", async (orig) => ({
  ...(await orig<typeof import("firebase/ai")>()),
  getGenerativeModel: (ai: unknown, params: unknown) => getGenerativeModel(ai, params),
}));

const { onDeviceRunner, onDeviceSceneRunner } = await import("./deviceModel");
const { NANO_VISION_OPTIONS } = await import("../nanoOptions");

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
