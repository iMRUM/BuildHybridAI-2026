import { describe, expect, it } from "vitest";
import { compactLog } from "../../../web/src/inference/text/compact";
import { renderAsk, renderDigest, type Pick } from "../../../web/src/inference/text/pick";
import { checkLog } from "./grade";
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

  // P67: partial reach. The app writes every sentence (P56), so a case whose expectations the app's
  // own wording can't meet would only ever fail live. Grade the ideal pick (every line) offline.
  it("partial-reach cases pass with the ideal pick", () => {
    const partial = L.filter((c) => c.events.some((e) => e.escalationRecipients));
    expect(partial.filter((c) => c.kind === "digest").length).toBeGreaterThanOrEqual(2);
    expect(partial.filter((c) => c.kind === "ask").length).toBeGreaterThanOrEqual(1);
    for (const c of partial) {
      const log = compact(c);
      const pick: Pick = { answer: "events", lines: log.lines.map((l) => l.n).slice(0, 3), reply: "yes" };
      const opts = { now: NOW_MS, timeZone: "UTC" };
      const answer = c.kind === "digest" ? renderDigest(pick, log, opts) : renderAsk(pick, log, opts);
      expect(checkLog(c, answer).filter((x) => !x.pass), `${c.id}: ${answer}`).toEqual([]);
    }
  });

  // P67 review: a digest's first sentence always says "only some" when any reach is partial, so the
  // cases must also fail a pick that skips the partial line (or picks nothing).
  it("partial-reach digests fail a pick that skips the partial line", () => {
    for (const c of L.filter((x) => x.kind === "digest" && x.events.some((e) => e.escalationRecipients))) {
      const log = compact(c);
      const opts = { now: NOW_MS, timeZone: "UTC" };
      const skip: Pick = { answer: "events", lines: log.lines.filter((l) => !/reached \d+ of \d+/.test(l.statusWords)).map((l) => l.n) };
      const picks: Pick[] = [{ answer: "none", lines: [] }, ...(skip.lines.length ? [skip] : [])];
      for (const p of picks) expect(checkLog(c, renderDigest(p, log, opts)).every((x) => x.pass), `${c.id} ${JSON.stringify(p)}`).toBe(false);
    }
  });
});
