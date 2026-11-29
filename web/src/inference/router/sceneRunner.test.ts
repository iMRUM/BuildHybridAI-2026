import { describe, expect, it, vi } from "vitest";

const getGenerativeModel = vi.fn();
vi.mock("firebase/ai", () => ({
  getGenerativeModel: (...a: unknown[]) => getGenerativeModel(...a),
  InferenceMode: { ONLY_ON_DEVICE: "only_on_device", ONLY_IN_CLOUD: "only_in_cloud", PREFER_ON_DEVICE: "prefer_on_device" },
  Schema: {},
}));

import { onDeviceSceneRunner } from "./deviceModel";
import { SCENE_JSON_SCHEMA } from "./scenePrompt";

describe("onDeviceSceneRunner (P85)", () => {
  it("is on-device only, with the scene schema", async () => {
    const generateContent = vi.fn(async () => ({ response: { text: () => '{"scene":"A mug"}' } }));
    getGenerativeModel.mockReturnValue({ generateContent });
    const run = onDeviceSceneRunner({} as never);
    const [, opts] = getGenerativeModel.mock.calls[0] as [unknown, { mode: string; onDeviceParams: { promptOptions: { responseConstraint: object } } }];
    expect(opts.mode).toBe("only_on_device");
    expect(opts.onDeviceParams.promptOptions.responseConstraint).toBe(SCENE_JSON_SCHEMA);
    const out = await run({ prompt: "p", jpeg: new Blob(["x"], { type: "image/jpeg" }), timeoutMs: 1000 });
    expect(out).toEqual({ text: '{"scene":"A mug"}', tokens: null });
  });
});
