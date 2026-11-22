import { beforeEach, describe, expect, it, vi } from "vitest";

const generateContent = vi.fn();
vi.mock("firebase/ai", async (orig) => ({
  ...(await orig<typeof import("firebase/ai")>()),
  getGenerativeModel: () => ({ generateContent }),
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
