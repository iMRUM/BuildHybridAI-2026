import { describe, expect, it } from "vitest";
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
