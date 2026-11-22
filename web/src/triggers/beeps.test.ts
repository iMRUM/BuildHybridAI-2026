import { describe, expect, it } from "vitest";
import { bandRatio, detectAlarmPattern } from "./beeps";
import { concat, mix, noise, RATE, silence, tone, windows } from "./testSignals";

/** Beep train: [on, off] pairs in seconds at `freq`, over faint room noise. */
function train(pairs: [number, number][], freq = 3100): Float32Array {
  const parts = pairs.flatMap(([on, off]) => [tone(freq, on, 0.3), silence(off)]);
  const sig = concat(silence(1), ...parts);
  return mix(sig, noise(sig.length / RATE, 0.002, 3));
}

describe("bandRatio", () => {
  it("is high for a 3.1 kHz tone, low for 1 kHz and for noise", () => {
    expect(bandRatio(tone(3100, 0.05, 0.3), RATE)).toBeGreaterThan(0.8);
    expect(bandRatio(tone(1000, 0.05, 0.3), RATE)).toBeLessThan(0.1);
    expect(bandRatio(noise(0.05, 0.3, 7), RATE)).toBeLessThan(0.3);
  });
});

describe("alarm patterns", () => {
  it("recognises T3 (smoke)", () => {
    expect(detectAlarmPattern(train([[0.5, 0.5], [0.5, 0.5], [0.5, 1.5]]), RATE)).toBe("t3");
  });

  it("recognises T4 (CO)", () => {
    expect(detectAlarmPattern(train([[0.1, 0.1], [0.1, 0.1], [0.1, 0.1], [0.1, 5]]), RATE)).toBe("t4");
  });

  it("ignores a continuous whistle", () => {
    expect(detectAlarmPattern(train([[4, 2]]), RATE)).toBeNull();
  });

  it("ignores an irregular beep train", () => {
    expect(detectAlarmPattern(train([[0.2, 0.3], [1.0, 1.2], [0.5, 2]]), RATE)).toBeNull();
  });

  it("needs three beeps", () => {
    expect(detectAlarmPattern(train([[0.5, 0.5], [0.5, 2]]), RATE)).toBeNull();
  });

  it("ignores T3 timing outside the alarm band", () => {
    expect(detectAlarmPattern(train([[0.5, 0.5], [0.5, 0.5], [0.5, 1.5]], 2000), RATE)).toBeNull();
  });
});

describe("detectAlarmPattern", () => {
  it("returns null for an empty or sub-window buffer", () => {
    expect(detectAlarmPattern(new Float32Array(0), RATE)).toBeNull();
    expect(detectAlarmPattern(silence(0.01), RATE)).toBeNull();
  });

  it("finds T3 ending at the buffer's last sample", () => {
    const b = () => tone(3100, 0.5, 0.3);
    expect(detectAlarmPattern(concat(silence(1), b(), silence(0.5), b(), silence(0.5), b()), RATE)).toBe("t3");
  });
});
