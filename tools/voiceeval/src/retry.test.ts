import { describe, expect, it } from "vitest";
import { withRetry } from "./retry";

const noWait = async () => {};

describe("withRetry", () => {
  it("checks the guard before every attempt, so a retry never goes out after a refusal", async () => {
    let attempts = 0;
    let checks = 0;
    const guard = () => {
      checks++;
      if (checks === 2) throw new Error("calls refused: the quota ended");
    };
    await expect(
      withRetry(async () => {
        attempts++;
        throw new Error("HTTP status: 429");
      }, { guard, wait: noWait }),
    ).rejects.toThrow(/calls refused/);
    expect(attempts).toBe(1);
  });

  it("retries 429 up to 4 tries and does not retry other errors", async () => {
    let n = 0;
    await expect(withRetry(async () => { n++; throw new Error("429"); }, { wait: noWait })).rejects.toThrow("429");
    expect(n).toBe(4);
    let m = 0;
    await expect(withRetry(async () => { m++; throw new Error("bad JSON"); }, { wait: noWait })).rejects.toThrow("bad JSON");
    expect(m).toBe(1);
  });
});
