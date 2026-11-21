import { describe, expect, it } from "vitest";
import { BUILTINS } from "../../../web/src/rules/builtins";
import { buildQuestions, type DeviceAnswer } from "../../../web/src/inference/router/devicePrompt";
import type { ClipEntry } from "./manifest";
import { toMarkdown } from "./metrics";
import { DEVICE_THRESHOLD } from "../../../web/src/inference/router/devicePrompt";
import { clipVerdict, deviceStats, deviceThresholds, emptyFramePersonRate, planDeviceClips, type DeviceClipRow, type FrameReply } from "./device";

const rules = BUILTINS.filter((r) => ["unattended-fire", "fire-attended", "stove-left-on"].includes(r.id));
const questions = buildQuestions(rules); // 1 = fire group, 2 = stove
const ans = (q: number, match: boolean): DeviceAnswer => ({ q, match, confidence: match ? 0.9 : 0.1, note: "" });
const frame = (personPresent: boolean, ...a: DeviceAnswer[]): FrameReply => ({
  ok: true,
  personPresent,
  answers: new Map(a.map((x) => [x.q, x])),
  latencyMs: 100,
});
const row = (clipId: string, labels: Record<string, boolean>, unattended: boolean | null, frames: FrameReply[]): DeviceClipRow => ({
  clipId,
  labels,
  unattended,
  questions,
  frames,
});
const stat = (rows: DeviceClipRow[], id: string) => deviceStats(rows).find((s) => s.ruleId === id)!;

describe("device scoring", () => {
  it("any matching frame makes the clip a match", () => {
    const r = row("c", { "stove-left-on": true }, true, [frame(false, ans(2, false)), frame(false, ans(2, true))]);
    expect(clipVerdict(r, "stove-left-on")).toBe("match");
    expect(clipVerdict(row("c", {}, true, [frame(false, ans(2, false))]), "stove-left-on")).toBe("no-match");
  });

  it('a frame that left the stove question unanswered is not a "no": all frames unanswered -> error, counted in errors, not TN', () => {
    const r = row("c", { "stove-left-on": false }, true, [frame(false, ans(1, false)), { ok: false, message: "x", latencyMs: 5 }]);
    expect(clipVerdict(r, "stove-left-on")).toBe("error");
    const s = stat([r], "stove-left-on");
    expect([s.errors, s.tn, s.fp]).toEqual([1, 0, 0]);
  });

  it("fire label is scored against the fire question", () => {
    const hit = row("a", { "fire-attended": true }, false, [frame(true, ans(1, true), ans(2, false))]);
    const miss = row("b", { "unattended-fire": true }, true, [frame(false, ans(1, false), ans(2, true))]);
    expect(clipVerdict(hit, "fire-attended")).toBe("match");
    expect(stat([hit, miss], "fire-attended")).toMatchObject({ tp: 1, fn: 0 });
    expect(stat([hit, miss], "unattended-fire")).toMatchObject({ tp: 0, fn: 1 });
  });

  it("presence row counts frames: 1 of 4 empty frames with a person -> fp 1, tn 3", () => {
    const r = row("e", { "stove-left-on": true }, true, [frame(true), frame(false), frame(false), frame(false)]);
    const p = stat([r, row("n", {}, null, [frame(true)])], "presence");
    expect([p.tp, p.fp, p.fn, p.tn]).toEqual([0, 1, 0, 3]);
  });

  it("emptyFramePersonRate -> {frames: 4, withPerson: 1}", () => {
    const r = row("e", {}, true, [frame(true), frame(false), frame(false), frame(false)]);
    const att = row("a", {}, false, [frame(true)]);
    expect(emptyFramePersonRate([r, att])).toEqual({ frames: 4, withPerson: 1 });
  });

  it("fire-on-stove+ row counts stove positives where the fire question matched", () => {
    const a = row("a", { "stove-left-on": true }, true, [frame(false, ans(1, true), ans(2, true))]);
    const b = row("b", { "stove-left-on": true }, true, [frame(false, ans(1, false), ans(2, true))]);
    const neg = row("c", { "stove-left-on": false }, true, [frame(false, ans(1, true), ans(2, false))]);
    const s = stat([a, b, neg], "fire-on-stove+");
    expect([s.tp, s.fn, s.recall]).toEqual([1, 1, 0.5]);
    const noFire = { ...a, questions: [questions[1]] };
    expect(deviceStats([noFire]).find((x) => x.ruleId === "fire-on-stove+")).toBeUndefined();
  });
});

describe("fire-on-stove+ sample size and device markdown", () => {
  const pos = (id: string) => row(id, { "stove-left-on": true }, true, [frame(false, ans(1, true), ans(2, true))]);

  it("fire-on-stove+ is 'enough' from positives alone (3 positives, no negatives)", () => {
    expect(stat([pos("a"), pos("b"), pos("c")], "fire-on-stove+").enough).toBe(true);
    expect(stat([pos("a"), pos("b")], "fire-on-stove+").enough).toBe(false);
  });

  it("other rows still need 3 positives and 3 negatives", () => {
    expect(stat([pos("a"), pos("b"), pos("c")], "stove-left-on").enough).toBe(false);
  });

  it("markdown threshold column shows the device threshold for every row", () => {
    const stats = deviceStats([pos("a"), pos("b"), pos("c")]);
    const th = deviceThresholds(stats);
    expect(Object.keys(th).sort()).toEqual(stats.map((s) => s.ruleId).sort());
    expect(Object.values(th).every((v) => v === DEVICE_THRESHOLD)).toBe(true);
    const md = toMarkdown(stats, { model: "m", promptVersion: 1, date: "d", costUsd: 0, thresholds: th, where: "on-device" });
    expect(md).toContain(`| ${DEVICE_THRESHOLD} |`);
  });
});

describe("planDeviceClips", () => {
  const mk = (id: string, count: number, labels: Record<string, boolean>): ClipEntry => ({
    id,
    file: `${id}.mp4`,
    modality: "visual",
    labels,
    room: "R",
    frames: { startSec: 0, count, spacingMs: 500 },
  });
  const a = mk("a", 4, { "stove-left-on": true });
  const b = mk("b", 2, { "person-fallen": false });
  const au: ClipEntry = { id: "au", file: "x.mp3", modality: "audio", labels: { "stove-left-on": true }, room: "R" };

  it("repeats the visual clips with a selected label, pass by pass", () => {
    const out = planDeviceClips([a, au, b], ["stove-left-on"], 2, 100);
    expect(out.clips.map((c) => c.id)).toEqual(["a", "a"]);
    expect(out.truncated).toBe(false);
  });

  it("stops before a clip that would exceed the frame-call cap", () => {
    const out = planDeviceClips([a, b], ["stove-left-on", "person-fallen"], 2, 10);
    expect(out.clips.map((c) => c.id)).toEqual(["a", "b", "a"]);
    expect(out.truncated).toBe(true);
  });
});
