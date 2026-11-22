// @vitest-environment node
// P47: how strict the T3 smoke-alarm check can be. Real harness clips (positives and
// negatives from the manifest, so new clips are covered), distant variants of every
// real alarm, and synthetic appliance beeps in the alarm band.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { detectAlarmPattern } from "./beeps";
import { decodeClip, hasFfmpeg, REPO } from "./clipFixtures";
import { concat, echo, mix, noise, pink, RATE, silence, tone } from "./testSignals";

type Entry = { id: string; file: string; modality: string; labels: Record<string, boolean> };
const manifest = JSON.parse(readFileSync(resolve(REPO, "tools/harness/clips/manifest.json"), "utf8"));
const audio = ((Array.isArray(manifest) ? manifest : manifest.clips) as Entry[]).filter((c) => c.modality === "audio");
const positives = audio.filter((c) => c.labels["smoke-alarm"] === true);
const negatives = audio.filter((c) => c.labels["smoke-alarm"] === false);

const scale = (sig: Float32Array, g: number) => sig.map((v) => v * g);

const withNoise = (sig: Float32Array, amp: number) => mix(sig, pink(sig.length / RATE, amp, 5));

const variants: [string, (s: Float32Array) => Float32Array][] = [
  ["gain 0.25", (s) => scale(s, 0.25)],
  ["gain 0.1", (s) => scale(s, 0.1)],
  ["gain 0.25 + noise 0.005", (s) => withNoise(scale(s, 0.25), 0.005)],
  ["gain 0.25 + noise 0.02", (s) => withNoise(scale(s, 0.25), 0.02)],
  ["gain 0.1 + noise 0.005", (s) => withNoise(scale(s, 0.1), 0.005)],
  ["gain 0.1 + noise 0.02", (s) => withNoise(scale(s, 0.1), 0.02)],
  ["gain 0.25 + echo 120 ms", (s) => echo(scale(s, 0.25), 120, 0.4)],
];

/**
 * smoke-alarm-real-1 is a 6 s cut with one complete T3 cycle, and its first beep starts
 * 100 ms after a partial beep from the cut. Echo fills that gap and merges them (1450 ms).
 * A live alarm keeps repeating, and every cycle starts after the 1.5 s pause, so the hub
 * still finds the pattern on the next cycle; the single fixed clip cannot.
 */
const KNOWN_LIMITS: [string, string][] = [["smoke-alarm-real-1", "gain 0.25 + echo 120 ms"]];

describe.skipIf(!hasFfmpeg)("T3 check on harness clips", () => {
  it.each(positives.map((c) => [c.id, c.file]))("smoke-alarm positive %s shows T3", (_id, file) => {
    expect(detectAlarmPattern(decodeClip(file)!, RATE)).toBe("t3");
  });

  it.each(negatives.map((c) => [c.id, c.file]))("negative %s shows no pattern", (_id, file) => {
    expect(detectAlarmPattern(decodeClip(file)!, RATE)).toBeNull();
  });

  const cases = positives.flatMap((c) => variants.map(([v, f]) => [c.id, v, c.file, f] as const));
  const isKnownLimit = (id: string, v: string) => KNOWN_LIMITS.some(([i, x]) => i === id && x === v);

  it.each(cases.filter(([id, v]) => !isKnownLimit(id, v)))("distant alarm %s (%s) keeps T3", (_id, _v, file, f) => {
    expect(detectAlarmPattern(f(decodeClip(file)!), RATE)).toBe("t3");
  });

  // Known limit, kept visible: fails today; if a detector change makes it pass, drop it from KNOWN_LIMITS.
  it.fails.each(cases.filter(([id, v]) => isKnownLimit(id, v)))("known limit: %s (%s) loses T3", (_id, _v, file, f) => {
    expect(detectAlarmPattern(f(decodeClip(file)!), RATE)).toBe("t3");
  });
});


/** Beep train at 3 kHz: [on, off] pairs in seconds, over faint noise. */
function train(pairs: [number, number][], freq = 3000): Float32Array {
  const sig = concat(silence(1), ...pairs.flatMap(([on, off]) => [tone(freq, on, 0.3), silence(off)]));
  return mix(sig, noise(sig.length / RATE, 0.002, 9));
}

describe("appliance beeps in the alarm band", () => {
  it.each<[string, [number, number][]]>([
    ["continuous 1.5 s tones (kettle-like)", [[1.5, 1], [1.5, 1]]],
    ["fast 0.15 s chirps (microwave, keypad)", Array.from({ length: 10 }, () => [0.15, 0.15] as [number, number])],
    ["two 0.5 s beeps", [[0.5, 0.5], [0.5, 2]]],
    ["1 s on / 1 s off", [[1, 1], [1, 1], [1, 1], [1, 1]]],
  ])("%s show no pattern", (_name, pairs) => {
    expect(detectAlarmPattern(train(pairs), RATE)).toBeNull();
  });

  // Known limit: rhythm and pitch cannot tell a timer that copies T3 exactly
  // (three 0.5 s beeps at 3 kHz, 0.5 s gaps) from a smoke alarm. The cloud still
  // has to answer "smoke alarm" for it to alert.
  it("a tone copying T3 exactly passes (known limit)", () => {
    expect(detectAlarmPattern(train([[0.5, 0.5], [0.5, 0.5], [0.5, 1.5]]), RATE)).toBe("t3");
  });
});
