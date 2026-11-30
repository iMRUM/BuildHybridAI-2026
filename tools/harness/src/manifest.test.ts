import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { BUILTIN_IDS } from "../../../web/src/rules/builtins";
import { validateManifest } from "./manifest";

const known = ["unattended-fire", "fire-attended", "person-fallen", "smoke-alarm", "baby-crying"];
const video = {
  id: "fire-1",
  file: "assets/demo/fire-unattended.mp4",
  modality: "visual",
  labels: { "unattended-fire": true },
  room: "Living room",
  unattended: true,
  frames: { startSec: 2, count: 4, spacingMs: 500 },
};
const audio = { id: "baby-1", file: "assets/demo/baby-crying.mp3", modality: "audio", labels: { "baby-crying": true }, room: "Nursery" };

describe("validateManifest", () => {
  it("accepts valid entries", () => {
    const r = validateManifest({ clips: [video, audio] }, known);
    expect(r.errors).toEqual([]);
    expect(r.clips).toHaveLength(2);
  });

  it.each([
    ["duplicate id", { clips: [video, video] }],
    ["unknown rule label", { clips: [{ ...audio, labels: { dog: true } }] }],
    ["video without frames", { clips: [{ ...video, frames: undefined }] }],
    ["frame count above 5", { clips: [{ ...video, frames: { startSec: 0, count: 6, spacingMs: 500 } }] }],
    ["audio with frames", { clips: [{ ...audio, frames: { startSec: 0, count: 3, spacingMs: 500 } }] }],
    ["empty labels", { clips: [{ ...audio, labels: {} }] }],
  ])("reports %s with the clip id", (_name, json) => {
    const r = validateManifest(json, known);
    expect(r.errors.length).toBeGreaterThan(0);
    expect(r.errors.join("\n")).toMatch(/fire-1|baby-1/);
  });

  it("accepts an image still without frames", () => {
    const img = { ...video, id: "still-1", file: "tools/harness/clips/kettle.jpg", frames: undefined };
    expect(validateManifest({ clips: [img] }, known).errors).toEqual([]);
  });

  it("rejects a non-object manifest", () => {
    expect(validateManifest(42, known).errors).not.toEqual([]);
  });
});

describe("repo manifest", () => {
  const repo = fileURLToPath(new URL("../../..", import.meta.url));
  const json = JSON.parse(readFileSync(join(repo, "tools/harness/clips/manifest.json"), "utf8"));
  const custom = JSON.parse(readFileSync(join(repo, "tools/harness/clips/custom-rules.json"), "utf8")).rules as { id: string }[];
  const r = validateManifest(json, [...(BUILTIN_IDS as string[]), ...custom.map((c) => c.id)]);
  const counts = (id: string) => {
    const labels = r.clips.flatMap((c) => (id in c.labels ? [c.labels[id]] : []));
    const pos = labels.filter(Boolean).length;
    return { pos, neg: labels.length - pos };
  };

  it("is valid and every file exists", () => {
    expect(r.errors).toEqual([]);
    expect(r.clips.length).toBeGreaterThan(0);
    for (const c of r.clips) expect(existsSync(join(repo, c.file)), c.file).toBe(true);
  });

  // P45: every rule needs at least 10 positives and 15 negatives, so one clip moves recall by ≤10 points.
  it("has at least 10 positives and 15 negatives for each rule", () => {
    const ids = ["unattended-fire", "fire-attended", "person-fallen", "stove-left-on", "smoke-alarm", "baby-crying", "glass-breaking", "call-for-help"];
    const short: string[] = [];
    for (const id of ids) {
      const labels = r.clips.flatMap((c) => (id in c.labels ? [c.labels[id]] : []));
      const pos = labels.filter(Boolean).length;
      const neg = labels.length - pos;
      if (pos < 10 || neg < 15) short.push(`${id} ${pos}/${neg}`);
    }
    expect(short, "rules below 10 positives / 15 negatives").toEqual([]);
  });

  // P53: at least 6 custom rules beyond the home, each with at least 10 positives and 15 negatives.
  // P92: classroom-collapsed is the demo Classroom rule's wording, checked on 3 classroom clips only
  // (docs/evidence/runs/2026-11-30-p92-*); it is evidence for that wording, not one of P53's scored rules.
  const EVIDENCE_ONLY = new Set(["classroom-collapsed"]);
  it("has at least 6 custom rules, each with 10 positives and 15 negatives", () => {
    expect(custom.filter((c) => !EVIDENCE_ONLY.has(c.id)).length).toBeGreaterThanOrEqual(6);
    for (const id of EVIDENCE_ONLY) expect(custom.map((c) => c.id), "evidence-only rule still listed").toContain(id);
    const short = custom.filter((c) => !EVIDENCE_ONLY.has(c.id)).map((c) => ({ id: c.id, ...counts(c.id) })).filter((c) => c.pos < 10 || c.neg < 15);
    expect(short, "custom rules below 10 positives / 15 negatives").toEqual([]);
  });

  it("lists every clip file in LICENSES.md", () => {
    const lic = readFileSync(join(repo, "tools/harness/clips/LICENSES.md"), "utf8");
    // Rows name a file relative to clips/ or by its repo path.
    const listed = (f: string) => lic.includes("`" + f + "`") || lic.includes("`" + f.replace(/^tools\/harness\/clips\//, "") + "`");
    const missing = [...new Set(r.clips.map((c) => c.file))].filter((f) => !listed(f));
    expect(missing).toEqual([]);
  });
});
