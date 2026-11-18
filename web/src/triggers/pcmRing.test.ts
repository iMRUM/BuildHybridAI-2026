import { describe, expect, it } from "vitest";
import { downsample, encodeWav, PcmRing, type DownsampleState } from "./pcmRing";

describe("downsample", () => {
  it.each([48000, 44100])("streams %i Hz → 16 kHz without dropping samples at chunk edges", (from) => {
    const n = from / 10; // 100 ms
    const input = new Float32Array(n).fill(0.5);
    let state: DownsampleState | undefined;
    const outs: Float32Array[] = [];
    for (let i = 0; i < n; i += 128) {
      const r = downsample(input.subarray(i, Math.min(n, i + 128)), from, 16000, state);
      state = r.state;
      outs.push(r.out);
    }
    const total = outs.reduce((s, o) => s + o.length, 0);
    expect(Math.abs(total - 1600)).toBeLessThanOrEqual(1);
    for (const o of outs) for (const v of o) expect(v).toBeCloseTo(0.5, 5);
  });
});

describe("PcmRing", () => {
  const rate = 16000;
  function filled(): PcmRing {
    const ring = new PcmRing(rate, 10);
    // 12 s of a ramp (sample i has value i), pushed in 100 ms chunks; ms clock starts at 1000.
    const chunk = 1600;
    for (let c = 0; c < 120; c++) {
      const s = new Float32Array(chunk);
      for (let i = 0; i < chunk; i++) s[i] = c * chunk + i;
      ring.push(s, 1000 + (c + 1) * 100);
    }
    return ring;
  }

  it("returns a window by time", () => {
    const ring = filled();
    expect(ring.latestAt).toBe(13_000);
    const w = ring.window(8_000, 13_000)!;
    expect(w.length).toBe(80_000);
    expect(w[w.length - 1]).toBe(120 * 1600 - 1);
    expect(w[0]).toBe(120 * 1600 - 80_000);
  });

  it("returns null when the window starts before what the ring holds", () => {
    expect(filled().window(13_000 - 11_000, 13_000)).toBeNull();
  });

  it("clamps a window that starts before the first sample ever (review fix)", () => {
    const ring = new PcmRing(16000, 10);
    ring.push(new Float32Array(32000).fill(0.1), 2000); // covers 0..2000 ms
    expect(ring.window(-3000, 2000)?.length).toBe(32000);
  });
});

describe("encodeWav", () => {
  it("writes a 16-bit mono WAV header and clamps samples", async () => {
    const s = new Float32Array(16000);
    s[0] = 1.5;
    const blob = encodeWav(s, 16000);
    expect(blob.type).toBe("audio/wav");
    expect(blob.size).toBe(44 + 32000);
    const b = new Uint8Array(await blob.arrayBuffer());
    const v = new DataView(b.buffer);
    const str = (o: number) => String.fromCharCode(...b.subarray(o, o + 4));
    expect(str(0)).toBe("RIFF");
    expect(str(8)).toBe("WAVE");
    expect(str(12)).toBe("fmt ");
    expect(v.getUint16(22, true)).toBe(1);
    expect(v.getUint32(24, true)).toBe(16000);
    expect(v.getUint16(34, true)).toBe(16);
    expect(v.getUint32(40, true)).toBe(32000);
    expect(v.getInt16(44, true)).toBe(32767);
  });
});
