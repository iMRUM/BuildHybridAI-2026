import { describe, expect, it, vi } from "vitest";

vi.mock("../firebase/app", () => ({ db: {}, storage: {} }));

import { createSoundResolver, validateSoundUpload, type SoundDoc } from "./soundsRepo";

const BAD_TYPE = "Pick an audio file (MP3, WAV, OGG, WebM, M4A or AAC).";
const TOO_BIG = "The file is too big: sounds must be under 1 MB.";
const BAD_NAME = "Give the sound a name (up to 40 characters).";

describe("validateSoundUpload", () => {
  it("accepts a small mpeg file with a name", () => {
    expect(validateSoundUpload({ size: 1_048_575, type: "audio/mpeg" }, "Dog")).toEqual([]);
  });
  it("rejects too big, wrong type, empty and long names", () => {
    expect(validateSoundUpload({ size: 1_048_576, type: "audio/mpeg" }, "Dog")).toEqual([TOO_BIG]);
    expect(validateSoundUpload({ size: 10, type: "video/mp4" }, "Dog")).toEqual([BAD_TYPE]);
    expect(validateSoundUpload({ size: 10, type: "audio/mpeg" }, "")).toEqual([BAD_NAME]);
    expect(validateSoundUpload({ size: 10, type: "audio/mpeg" }, "x".repeat(41))).toEqual([BAD_NAME]);
  });
});

const doc = (id: string): SoundDoc => ({
  id,
  name: "Dog",
  path: `households/h/sounds/${id}`,
  contentType: "audio/mpeg",
  size: 10,
  createdAt: null,
  createdBy: "u",
});

describe("createSoundResolver", () => {
  it("resolves a built-in without a lookup", async () => {
    const getDoc = vi.fn();
    const r = createSoundResolver({ getDoc, getUrl: vi.fn() });
    expect(await r("bark")).toEqual({ id: "bark", url: "/sounds/bark.mp3" });
    expect(getDoc).not.toHaveBeenCalled();
  });
  it("resolves an upload and caches it", async () => {
    const getDoc = vi.fn(async (id: string) => doc(id));
    const getUrl = vi.fn(async () => "https://x/y.mp3");
    const r = createSoundResolver({ getDoc, getUrl });
    expect(await r("abc")).toEqual({ id: "abc", url: "https://x/y.mp3" });
    await r("abc");
    expect(getUrl).toHaveBeenCalledTimes(1);
    expect(getDoc).toHaveBeenCalledTimes(1);
  });
  it("falls back to chime and warns on a missing doc", async () => {
    const warn = vi.fn();
    const r = createSoundResolver({ getDoc: async () => null, getUrl: vi.fn(), warn });
    expect(await r("gone")).toEqual({ id: "chime", url: "/sounds/chime.mp3" });
    expect(warn).toHaveBeenCalledTimes(1);
  });
  it("falls back to chime when the URL fails", async () => {
    const warn = vi.fn();
    const r = createSoundResolver({
      getDoc: async (id) => doc(id),
      getUrl: async () => {
        throw new Error("nope");
      },
      warn,
    });
    expect(await r("abc")).toEqual({ id: "chime", url: "/sounds/chime.mp3" });
    expect(warn).toHaveBeenCalledTimes(1);
  });
});
