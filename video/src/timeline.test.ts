import { describe, expect, it } from "vitest";
import type { Marks } from "../capture/marks";
import { loadScript } from "./script";
import { buildTimeline, CUT_CAPTIONS, type Shot } from "./timeline";

const marks: Marks = {
  hubReady: 3, fireTrigger: 140, fireOnDevice: 142, fireCloud: 146, mainAlert: 148, siren: 147, escalated: 232,
  ruleTyped: 345, ruleSaved: 362, catMatch: 380, bark: 381, catGone: 404,
  fallOnDevice: 470, fallCloud: 474, checkinAsk: 478, checkinNoAnswer: 492, backupFallAlert: 494,
  infoOpen: 600, takeEnd: 612,
};
const vo = { story: 10.8, intro: 13.7, fire: 18.8, cat: 11.0, fall: 9.0, hybrid: 9.5, end: 2.6 };
const total = (s: Shot[]) => s[s.length - 1].fromSec + s[s.length - 1].durSec;

describe("buildTimeline", () => {
  const shots = buildTimeline(loadScript(), marks, vo);

  it("fits in 175 s", () => {
    expect(total(shots)).toBeLessThanOrEqual(175);
  });

  it("is contiguous", () => {
    for (let i = 1; i < shots.length; i++) expect(shots[i].fromSec).toBeCloseTo(shots[i - 1].fromSec + shots[i - 1].durSec, 5);
  });

  it("puts fire before cat", () => {
    const firstFire = shots.findIndex((s) => s.beat === "fire");
    const firstCat = shots.findIndex((s) => s.beat === "cat");
    expect(firstFire).toBeGreaterThan(-1);
    expect(firstFire).toBeLessThan(firstCat);
  });

  it("cuts the escalation wait with its caption", () => {
    const fire = shots.filter((s) => s.beat === "fire");
    expect(fire.some((s) => s.cutCaption === CUT_CAPTIONS.escalation)).toBe(true);
    const esc = fire.find((s) => s.cutCaption === CUT_CAPTIONS.escalation)!;
    expect(esc.source.inSec! + esc.durSec).toBeGreaterThan(marks.escalated);
  });

  it("cuts the check-in wait with its caption", () => {
    expect(shots.some((s) => s.beat === "fall" && s.cutCaption === CUT_CAPTIONS.checkin)).toBe(true);
  });

  it("gives every beat at least its narration plus 0.5 s", () => {
    for (const [id, sec] of Object.entries(vo)) {
      const d = shots.filter((s) => s.beat === id).reduce((a, s) => a + s.durSec, 0);
      expect(d, id).toBeGreaterThanOrEqual(sec + 0.5);
    }
  });

  it("throws when a mark is missing", () => {
    const m: Partial<Marks> = { ...marks };
    delete m.bark;
    expect(() => buildTimeline(loadScript(), m as Marks, vo)).toThrow(/bark/);
  });

  it("throws when narration pushes the total past 175 s", () => {
    expect(() => buildTimeline(loadScript(), marks, { ...vo, story: 80 })).toThrow(/175/);
  });
});
