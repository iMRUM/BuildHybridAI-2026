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
  const r = validateManifest(json, BUILTIN_IDS as string[]);

  it("is valid and every file exists", () => {
    expect(r.errors).toEqual([]);
    expect(r.clips.length).toBeGreaterThan(0);
    for (const c of r.clips) expect(existsSync(join(repo, c.file)), c.file).toBe(true);
  });

  it("has at least 3 positives and 3 negatives for each scored rule", () => {
    for (const id of ["unattended-fire", "smoke-alarm", "baby-crying", "glass-breaking", "call-for-help", "stove-left-on"]) {
      const labels = r.clips.flatMap((c) => (id in c.labels ? [c.labels[id]] : []));
      expect(labels.filter(Boolean).length, id).toBeGreaterThanOrEqual(3);
      expect(labels.filter((l) => !l).length, id).toBeGreaterThanOrEqual(3);
    }
  });
});
