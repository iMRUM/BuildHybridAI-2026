export type DownsampleState = { acc: number; count: number; consumed: number; boundary: number };

/**
 * Streaming box-filter decimation (averages the input samples that fall into
 * each output sample). Non-integer ratios are fine; pass `state` back in so
 * chunk edges neither drop nor duplicate samples.
 */
export function downsample(
  input: Float32Array,
  fromRate: number,
  toRate: number,
  carry?: DownsampleState,
): { out: Float32Array; state: DownsampleState } {
  const step = fromRate / toRate;
  let { acc, count, consumed, boundary } = carry ?? { acc: 0, count: 0, consumed: 0, boundary: step };
  const out: number[] = [];
  for (let i = 0; i < input.length; i++) {
    acc += input[i];
    count++;
    consumed++;
    if (consumed >= boundary) {
      out.push(acc / count);
      acc = 0;
      count = 0;
      boundary += step;
    }
  }
  // Keep the counters small.
  const whole = Math.floor(consumed);
  return { out: Float32Array.from(out), state: { acc, count, consumed: consumed - whole, boundary: boundary - whole } };
}

/** The last `seconds` of mono PCM, addressable by wall-clock time (ms). */
export class PcmRing {
  private readonly buf: Float32Array;
  private written = 0;
  private _latestAt: number | null = null;

  constructor(
    readonly rate: number,
    seconds: number,
  ) {
    this.buf = new Float32Array(Math.round(rate * seconds));
  }

  get latestAt(): number | null {
    return this._latestAt;
  }

  /** `endAt` is the time (ms) of the last sample in `samples`. */
  push(samples: Float32Array, endAt: number): void {
    const cap = this.buf.length;
    const src = samples.length > cap ? samples.subarray(samples.length - cap) : samples;
    const skipped = samples.length - src.length;
    this.written += skipped;
    const pos = this.written % cap;
    const first = Math.min(src.length, cap - pos);
    this.buf.set(src.subarray(0, first), pos);
    this.buf.set(src.subarray(first), 0);
    this.written += src.length;
    this._latestAt = endAt;
  }

  /** Samples between two times, or null when `startAt` is older than the ring holds. */
  window(startAt: number, endAt: number): Float32Array | null {
    if (this._latestAt === null) return null;
    const idx = (t: number) => this.written - Math.round(((this._latestAt! - t) * this.rate) / 1000);
    const cap = this.buf.length;
    const raw = idx(startAt);
    // Before the first sample ever: clamp (a shorter clip). Overwritten already: null (expired).
    if (raw < 0 ? this.written > cap : this.written - raw > cap) return null;
    const start = Math.max(0, raw);
    const end = Math.min(this.written, idx(endAt));
    if (end <= start) return null;
    const out = new Float32Array(end - start);
    for (let i = start, o = 0; i < end; i++, o++) out[o] = this.buf[i % cap];
    return out;
  }
}

/** 16-bit PCM mono WAV. */
export function encodeWav(samples: Float32Array, rate: number): Blob {
  const data = samples.length * 2;
  const buf = new ArrayBuffer(44 + data);
  const v = new DataView(buf);
  const str = (o: number, s: string) => {
    for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i));
  };
  str(0, "RIFF");
  v.setUint32(4, 36 + data, true);
  str(8, "WAVE");
  str(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, 1, true); // mono
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  str(36, "data");
  v.setUint32(40, data, true);
  for (let i = 0; i < samples.length; i++) {
    const x = Math.max(-1, Math.min(1, samples[i]));
    v.setInt16(44 + i * 2, x < 0 ? Math.round(x * 32768) : Math.round(x * 32767), true);
  }
  return new Blob([buf], { type: "audio/wav" });
}
