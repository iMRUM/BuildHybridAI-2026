import { beforeEach, describe, expect, it, vi } from "vitest";

const generateContent = vi.fn();
const modelArgs: unknown[][] = [];
vi.mock("firebase/ai", async (orig) => ({
  ...(await orig<typeof import("firebase/ai")>()),
  getGenerativeModel: (...a: unknown[]) => {
    modelArgs.push(a);
    return { generateContent };
  },
}));

const { cloudVisionRunner } = await import("./deviceModel");
const { costEntries, resetCost } = await import("../cost/ledger");

describe("cloudVisionRunner cost (P50)", () => {
  beforeEach(() => {
    generateContent.mockReset();
    resetCost();
  });

  it("records each cloud-vision frame as a vision entry with its tokens", async () => {
    generateContent.mockResolvedValue({
      response: { text: () => "[]", usageMetadata: { promptTokenCount: 1500, candidatesTokenCount: 40, totalTokenCount: 1540 } },
    });
    const run = cloudVisionRunner({} as never, () => "gemini-3.5-flash-lite");
    await run({ prompt: "p", jpeg: new Blob(["x"], { type: "image/jpeg" }), timeoutMs: 5000 } as never);
    expect(costEntries(Date.now())).toEqual([
      expect.objectContaining({ kind: "vision", model: "gemini-3.5-flash-lite", where: "cloud", inputTokens: 1500, outputTokens: 40 }),
    ]);
  });
});

describe("cloudVisionRunner boxes (P72)", () => {
  beforeEach(() => {
    generateContent.mockReset();
    generateContent.mockResolvedValue({ response: { text: () => "{}", usageMetadata: {} } });
    modelArgs.length = 0;
  });
  const schemaOf = () => JSON.stringify(modelArgs[0][1]);
  const jpeg = new Blob(["x"], { type: "image/jpeg" });

  it("sends today's schema without boxes", async () => {
    await cloudVisionRunner({} as never, () => "m")({ prompt: "p", jpeg, timeoutMs: 5000 });
    expect(schemaOf()).not.toContain("box_2d");
  });

  it("sends the box schema when asked", async () => {
    await cloudVisionRunner({} as never, () => "m")({ prompt: "p", jpeg, timeoutMs: 5000, boxes: true });
    expect(schemaOf()).toContain("box_2d");
    expect(schemaOf()).toContain("people");
  });
});
