import { describe, expect, it } from "vitest";
import { bandRatio, BeepTracker, matchAlarmPattern } from "./beeps";
import { concat, mix, noise, RATE, silence, tone, windows } from "./testSignals";

/** Beep train: [on, off] pairs in seconds at `freq`, over faint room noise. */
function train(pairs: [number, number][], freq = 3100): Float32Array {
  const parts = pairs.flatMap(([on, off]) => [tone(freq, on, 0.3), silence(off)]);
  const sig = concat(silence(1), ...parts);
  return mix(sig, noise(sig.length / RATE, 0.002, 3));
}

function patternOf(sig: Float32Array): "t3" | "t4" | null {
  const t = new BeepTracker();
  let end = 0;
  let found: "t3" | "t4" | null = null;
  for (const [w, at] of windows(sig)) {
    t.push(w, at, 50, RATE);
    end = at;
    found ??= matchAlarmPattern(t.segments(at - 10_000), at);
  }
  return found ?? matchAlarmPattern(t.segments(end - 10_000), end);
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
    expect(patternOf(train([[0.5, 0.5], [0.5, 0.5], [0.5, 1.5]]))).toBe("t3");
  });

  it("recognises T4 (CO)", () => {
    expect(patternOf(train([[0.1, 0.1], [0.1, 0.1], [0.1, 0.1], [0.1, 5]]))).toBe("t4");
  });

  it("ignores a continuous whistle", () => {
    expect(patternOf(train([[4, 2]]))).toBeNull();
  });

  it("ignores an irregular beep train", () => {
    expect(patternOf(train([[0.2, 0.3], [1.0, 1.2], [0.5, 2]]))).toBeNull();
  });

  it("needs three beeps", () => {
    expect(patternOf(train([[0.5, 0.5], [0.5, 2]]))).toBeNull();
  });

  it("ignores T3 timing outside the alarm band", () => {
    expect(patternOf(train([[0.5, 0.5], [0.5, 0.5], [0.5, 1.5]], 2000))).toBeNull();
  });
});
