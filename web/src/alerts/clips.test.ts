import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("firebase/storage", () => ({
  ref: vi.fn(),
  uploadBytes: vi.fn(),
  getBlob: vi.fn(),
}));
vi.mock("firebase/firestore", () => ({ doc: vi.fn(), updateDoc: vi.fn() }));

import { getBlob, uploadBytes } from "firebase/storage";
import { updateDoc } from "firebase/firestore";
import type { Firestore } from "firebase/firestore";
import type { FirebaseStorage } from "firebase/storage";
import type { Action, EventDoc } from "../rules/model";
import { CLIP_MAX_BYTES, clipPath, clipPlaceholder, loadClip, shouldUploadClip, uploadEventClip } from "./clips";

const deps = { db: {} as Firestore, storage: {} as FirebaseStorage };
const escalate: Action[] = [{ type: "push" }, { type: "escalate" }];

beforeEach(() => vi.clearAllMocks());

describe("shouldUploadClip", () => {
  it("is true only when the rule escalates", () => {
    expect(shouldUploadClip([{ type: "push" }])).toBe(false);
    expect(shouldUploadClip([{ type: "sound", sound: "bark", on: "detecting" }])).toBe(false);
    expect(shouldUploadClip([])).toBe(false);
    expect(shouldUploadClip(escalate)).toBe(true);
  });
});

describe("clipPath", () => {
  it("builds the storage path", () => {
    expect(clipPath("h", "e1")).toBe("households/h/events/e1/clip.webm");
  });
});

describe("uploadEventClip", () => {
  it("refuses push-only events without touching storage", async () => {
    expect(await uploadEventClip(deps, "h", "e1", [{ type: "push" }], new Blob(["v"]))).toBeNull();
    expect(uploadBytes).not.toHaveBeenCalled();
    expect(updateDoc).not.toHaveBeenCalled();
  });

  it("refuses a clip at or over the size cap", async () => {
    const big = new Blob([new Uint8Array(CLIP_MAX_BYTES)], { type: "video/webm" });
    expect(await uploadEventClip(deps, "h", "e1", escalate, big)).toBeNull();
    expect(uploadBytes).not.toHaveBeenCalled();
  });

  it("uploads as video/webm, then sets clipPath", async () => {
    const blob = new Blob(["v"], { type: "video/webm;codecs=vp8" });
    expect(await uploadEventClip(deps, "h", "e1", escalate, blob)).toBe("households/h/events/e1/clip.webm");
    expect(uploadBytes).toHaveBeenCalledWith(undefined, blob, { contentType: "video/webm" });
    expect(updateDoc).toHaveBeenCalledWith(undefined, { clipPath: "households/h/events/e1/clip.webm" });
  });
});

describe("clipPlaceholder", () => {
  const now = 1_000_000;
  const ev = (actions: Action[], ageMs: number | null) =>
    ({ actions, createdAt: ageMs === null ? null : { toMillis: () => now - ageMs } }) as unknown as EventDoc;
  it("is uploading only for fresh escalate events", () => {
    expect(clipPlaceholder(ev(escalate, 10_000), now)).toBe("uploading");
    expect(clipPlaceholder(ev(escalate, null), now)).toBe("uploading");
    expect(clipPlaceholder(ev(escalate, 40_000), now)).toBe("none");
    expect(clipPlaceholder(ev([{ type: "push" }], 1_000), now)).toBe("none");
  });
});

describe("loadClip", () => {
  it("maps a missing object to expired", async () => {
    vi.mocked(getBlob).mockRejectedValueOnce({ code: "storage/object-not-found" });
    expect(await loadClip(deps.storage, "p")).toEqual({ kind: "expired" });
  });
  it("loads into an object URL", async () => {
    vi.mocked(getBlob).mockResolvedValueOnce(new Blob(["v"]));
    URL.createObjectURL = vi.fn(() => "blob:clip");
    expect(await loadClip(deps.storage, "p")).toEqual({ kind: "loaded", url: "blob:clip" });
  });
});
