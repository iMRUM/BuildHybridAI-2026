import { describe, expect, it } from "vitest";
import { compactLog } from "../../../web/src/inference/text/compact";
import homes from "../cases/homes.json";
import logs from "../cases/logs.json";
import rules from "../cases/rules.json";
import { logEvents, NOW_MS, validateAll, type LogCase, type RuleCase } from "./cases";

const R = rules as RuleCase[];
const L = logs as LogCase[];
const compact = (c: LogCase) => compactLog(logEvents(c, NOW_MS), { now: NOW_MS, timeZone: "UTC", budget: c.budget });

describe("committed cases", () => {
  it("are all valid", () => {
    expect(validateAll(R, L, homes)).toEqual([]);
  });

  it("rule writer: at least 40, with the hard kinds covered", () => {
    expect(R.length).toBeGreaterThanOrEqual(40);
    expect(R.filter((c) => !c.expect.ok).length).toBeGreaterThanOrEqual(8);
    expect(R.filter((c) => c.expect.modality === "audio").length).toBeGreaterThanOrEqual(8);
    expect(R.filter((c) => c.expect.actionsInclude?.some((a) => a.startsWith("sound:"))).length).toBeGreaterThanOrEqual(5);
    expect(R.filter((c) => c.expect.rooms === "all").length).toBeGreaterThanOrEqual(3);
  });

  it("digest and Ask: at least 20, with the hard kinds covered", () => {
    expect(L.length).toBeGreaterThanOrEqual(20);
    expect(L.filter((c) => c.kind === "digest").length).toBeGreaterThanOrEqual(7);
    expect(L.filter((c) => c.kind === "ask").length).toBeGreaterThanOrEqual(12);
    expect(L.filter((c) => c.expect.dontKnow).length).toBeGreaterThanOrEqual(3);
    expect(L.some((c) => c.kind === "digest" && c.events.length === 0)).toBe(true);
    expect(L.some((c) => compact(c).omitted > 0)).toBe(true);
  });

  it("every room a case expects to be mentioned is in the log the model sees", () => {
    for (const c of L) {
      const text = compact(c).text.toLowerCase();
      const rooms = new Set(c.events.map((e) => e.room.toLowerCase()));
      for (const group of c.expect.mention) {
        const roomWords = group.filter((w) => rooms.has(w.toLowerCase()));
        if (roomWords.length) expect(roomWords.some((w) => text.includes(w.toLowerCase())), `${c.id}: ${group.join("|")}`).toBe(true);
      }
    }
  });
});
