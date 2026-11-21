import { describe, expect, it } from "vitest";
import { isWav, pcmToWav } from "./wav";

const ascii = (b: Uint8Array, from: number, to: number) => String.fromCharCode(...b.slice(from, to));

describe("pcmToWav", () => {
  it("writes a 44-byte PCM header for 24 kHz mono 16-bit", () => {
    const pcm = new Uint8Array([1, 2, 3, 4, 5, 6]);
    const wav = pcmToWav(pcm);
    const v = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
    expect(wav.length).toBe(44 + 6);
    expect(ascii(wav, 0, 4)).toBe("RIFF");
    expect(ascii(wav, 8, 12)).toBe("WAVE");
    expect(v.getUint32(4, true)).toBe(36 + 6);
    expect(v.getUint16(22, true)).toBe(1); // channels
    expect(v.getUint32(24, true)).toBe(24000);
    expect(v.getUint16(34, true)).toBe(16);
    expect(ascii(wav, 36, 40)).toBe("data");
    expect(v.getUint32(40, true)).toBe(6);
    expect([...wav.slice(44)]).toEqual([1, 2, 3, 4, 5, 6]);
  });
});

describe("isWav", () => {
  it("accepts our WAV and rejects other bytes", () => {
    expect(isWav(pcmToWav(new Uint8Array(4)))).toBe(true);
    expect(isWav(new Uint8Array([1, 2, 3]))).toBe(false);
    expect(isWav(new Uint8Array(64))).toBe(false);
  });
});
