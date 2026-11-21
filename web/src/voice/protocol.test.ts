import { describe, expect, it } from "vitest";
import { chunkCount, fromBase64, SPEAK_CHUNK_BYTES, toBase64 } from "./protocol";

describe("speech wire protocol", () => {
  it("round-trips bytes through base64", () => {
    const b = new Uint8Array(70_000).map((_, i) => (i * 31) % 256);
    expect([...fromBase64(toBase64(b))]).toEqual([...b]);
  });
  it("counts 16 KB chunks", () => {
    expect(chunkCount(1)).toBe(1);
    expect(chunkCount(SPEAK_CHUNK_BYTES)).toBe(1);
    expect(chunkCount(SPEAK_CHUNK_BYTES + 1)).toBe(2);
  });
});
