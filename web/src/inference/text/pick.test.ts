import { Timestamp } from "firebase/firestore";
import { describe, expect, it } from "vitest";
import { compactLog, type LogLine } from "./compact";
import { demoEvents, eventFromSpec } from "./fixtures";
import { lineSentence, MAX_PICKED, parsePick, renderAsk, renderDigest, type Pick } from "./pick";

const NOW = Date.UTC(2026, 10, 21, 18, 0);
const opts = { now: NOW, timeZone: "UTC" };
const log = compactLog(demoEvents(NOW), opts);
const n = (pred: (l: LogLine) => boolean) => log.lines.find(pred)!.n;
const fall = n((l) => l.ruleName === "Person fallen");
const cat = n((l) => l.ruleName === "Cat on counter");
const sentences = (s: string) => s.split(/[.!?](?:\s|$)/).filter((x) => x.trim() !== "").length;

describe("parsePick", () => {
  it("accepts a good pick, also fenced", () => {
    expect(parsePick(`{"answer":"events","lines":[${fall},${cat}]}`, log)).toEqual({ ok: true, pick: { answer: "events", lines: [fall, cat] } });
    expect(parsePick('```json\n{"answer":"none","lines":[]}\n```', log)).toEqual({ ok: true, pick: { answer: "none", lines: [] } });
  });
  it("rejects what cannot be trusted", () => {
    for (const t of [
      "garbage",
      "[2]",
      '{"answer":"maybe","lines":[1]}',
      '{"answer":"events","lines":[0]}',
      `{"answer":"events","lines":[${log.lines.length + 1}]}`,
      '{"answer":"events","lines":["2"]}',
      '{"answer":"events","lines":[1,1]}',
      '{"answer":"events","lines":[]}',
      '{"answer":"events"}',
    ])
      expect(parsePick(t, log).ok, t).toBe(false);
  });
  it("ignores lines for none/unknown and keeps at most MAX_PICKED", () => {
    expect(parsePick('{"answer":"unknown","lines":[1,2]}', log)).toEqual({ ok: true, pick: { answer: "unknown", lines: [] } });
    const four = parsePick('{"answer":"events","lines":[1,2,3,4]}', log);
    expect(four.ok && four.pick.lines).toEqual([1, 2, 3].slice(0, MAX_PICKED));
  });
  it("an omitted line of a trimmed log cannot be picked", () => {
    const many = Array.from({ length: 200 }, (_, i) => ({ ...demoEvents(NOW)[0], id: `g${i}`, room: `Room ${i}`, createdAt: Timestamp.fromMillis(NOW - i * 60_000) }));
    const small = compactLog(many, { ...opts, budget: 600 });
    expect(parsePick(`{"answer":"events","lines":[${small.lines.length + 1}]}`, small).ok).toBe(false);
  });
});

describe("lineSentence", () => {
  const line = (pred: (l: LogLine) => boolean) => log.lines.find(pred)!;
  it("a single event", () => {
    expect(lineSentence(line((l) => l.ruleName === "Person fallen"), opts)).toBe("Person fallen in the Hallway at 16:00: confirmed in cloud, acknowledged.");
  });
  it("a group", () => {
    const s = lineSentence(line((l) => l.count > 1), opts);
    expect(s).toContain("3 times");
    expect(s).toContain("Kitchen");
    expect(s).toContain("11:20–12:00");
  });
  it('a door, porch or gate takes "at the", a room "in the" (P56 eval: "in the Front door")', () => {
    const at = (room: string) => lineSentence({ ...line((l) => l.ruleName === "Person fallen"), room }, opts);
    expect(at("Front door")).toContain("at the Front door at 16:00");
    expect(at("Back porch")).toContain("at the Back porch");
    expect(at("Kitchen")).toContain("in the Kitchen");
  });

  it("false alarms say they were not real", () => {
    expect(lineSentence(line((l) => l.dismissed), opts)).toContain("false alarm avoided");
    const spec = {
      id: "b", ago: 50 * 60_000, ruleId: "baby", ruleName: "Baby crying", ruleKind: "builtin" as const, severity: "warning" as const,
      modality: "audio" as const, room: "Nursery", sourceName: "Nursery mic", status: "confirmed" as const, cloud: true,
      alertText: null, ack: "false_alarm" as const, escalated: false, unattended: null,
    };
    const marked = compactLog([eventFromSpec(NOW, spec)], opts);
    expect(lineSentence(marked.lines[0], opts)).toContain("not real");
  });
});

describe("renderAsk", () => {
  it("none, unknown and events", () => {
    expect(renderAsk({ answer: "none", lines: [] }, log, opts)).toBe("Nothing was detected for that in the last 24 hours.");
    expect(renderAsk({ answer: "unknown", lines: [] }, log, opts)).toMatch(/^I don't know\./);
    const pick: Pick = { answer: "events", lines: [fall, cat, 1] };
    const a = renderAsk(pick, log, opts);
    expect(a).toContain("Hallway at 16:00");
    expect(sentences(a)).toBeLessThanOrEqual(3);
    expect(a).not.toMatch(/\*\*|^\s*[-*]\s/m);
  });
});

describe("yes/no reply (P56 eval: a02, a05, a09 expect a yes)", () => {
  const fa = n((l) => l.dismissed);
  it("parses an optional reply and drops anything else", () => {
    expect(parsePick(`{"answer":"events","lines":[${fall}],"reply":"yes"}`, log)).toEqual({ ok: true, pick: { answer: "events", lines: [fall], reply: "yes" } });
    expect(parsePick(`{"answer":"events","lines":[${fall}],"reply":"maybe"}`, log)).toEqual({ ok: true, pick: { answer: "events", lines: [fall] } });
  });
  it("leads with the reply, without adding a sentence", () => {
    const a = renderAsk({ answer: "events", lines: [fall, cat, 1], reply: "yes" }, log, opts);
    expect(a).toMatch(/^Yes: Person fallen in the Hallway/);
    expect(sentences(a)).toBeLessThanOrEqual(3);
  });
  it("a yes about false alarms only is dropped (the data says it was not real)", () => {
    expect(renderAsk({ answer: "events", lines: [fa], reply: "yes" }, log, opts)).toMatch(/^Unattended fire/);
  });
  it("final review: a no in front of a real event is dropped (a12: 'No: Package at door…' for a lock question)", () => {
    const pkg = renderAsk({ answer: "events", lines: [fall], reply: "no" }, log, opts);
    expect(pkg).toMatch(/^Person fallen/);
    expect(renderAsk({ answer: "events", lines: [fa], reply: "no" }, log, opts)).toMatch(/^No: /);
    expect(renderAsk({ answer: "events", lines: [fa, fall], reply: "yes" }, log, opts)).toMatch(/^Yes: /);
  });

  it("one dismissed false alarm says 'one'", () => {
    expect(renderAsk({ answer: "events", lines: [fa] }, log, opts)).toContain("one false alarm avoided");
  });
});

describe("renderDigest", () => {
  it("leads with the exact totals, then the picked lines, at most 4 sentences", () => {
    const d = renderDigest({ answer: "events", lines: [fall, cat, 1] }, log, opts);
    // P56 eval d02/d06: every event type is named, from the exact tallies.
    expect(
      d.startsWith("7 events while you were out: 6 real (Cat on counter 3, Baby crying 1, Person fallen 1, Unattended fire 1), 1 false alarm avoided; 2 not acknowledged."),
    ).toBe(true);
    expect(d).toContain("Hallway");
    expect(sentences(d)).toBeLessThanOrEqual(4);
  });
  it("P59: counts alerts whose escalation reached nobody", () => {
    const [, , fire] = demoEvents(NOW);
    const one = compactLog([{ ...fire, escalationResult: "no-devices" }], opts);
    expect(renderDigest({ answer: "none", lines: [] }, one, opts)).toContain("; 1 not acknowledged; 1 alert couldn't reach your backup contacts.");
    const seen = { by: "owner", at: Timestamp.fromMillis(NOW), kind: "seen" as const };
    const two = compactLog(
      [
        { ...fire, id: "a", ack: seen, escalationResult: "no-devices" },
        { ...fire, id: "b", ack: seen, escalatedAt: null, escalationResult: "failed" },
      ],
      opts,
    );
    expect(renderDigest({ answer: "none", lines: [] }, two, opts)).toContain("; all acknowledged; 2 alerts couldn't reach your backup contacts.");
    expect(renderDigest({ answer: "none", lines: [] }, log, opts)).not.toContain("couldn't reach");
  });
  it("P65: counts alerts that reached only some backup contacts", () => {
    const [, , fire] = demoEvents(NOW);
    const partial = { ...fire, id: "p", escalationResult: "sent" as const, escalationRecipients: { u1: "sent" as const, u2: "no-devices" as const } };
    const one = compactLog([partial], opts);
    expect(renderDigest({ answer: "none", lines: [] }, one, opts)).toContain("; 1 not acknowledged; 1 alert reached only some of your backup contacts.");
    const both = compactLog([partial, { ...fire, id: "u", escalationResult: "no-devices" }], opts);
    const d = renderDigest({ answer: "none", lines: [] }, both, opts);
    expect(d).toContain("; 1 alert couldn't reach your backup contacts; 1 alert reached only some of your backup contacts.");
    expect(d).not.toContain("..");
    expect(renderDigest({ answer: "none", lines: [] }, log, opts)).not.toContain("reached only some");
  });
  it("only false alarms gets a fixed sentence", () => {
    const fa = compactLog([demoEvents(NOW).find((e) => e.status === "dismissed")!], opts);
    const d = renderDigest({ answer: "none", lines: [] }, fa, opts);
    expect(d).toMatch(/1 false alarm/);
    expect(d).toMatch(/nothing real/i);
    // P56 eval d03: say what the false alarms were.
    expect(d).toContain("Unattended fire in the Kitchen at 13:00");
  });
});
