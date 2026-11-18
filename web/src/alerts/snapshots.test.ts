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
import {
  loadSnapshot,
  shouldUploadSnapshot,
  snapshotPath,
  snapshotPlaceholder,
  uploadEventSnapshot,
} from "./snapshots";

const sound: Action[] = [{ type: "sound", sound: "bark", on: "detecting" }];

beforeEach(() => vi.clearAllMocks());

describe("shouldUploadSnapshot", () => {
  it("is true only for push or escalate", () => {
    expect(shouldUploadSnapshot(sound)).toBe(false);
    expect(shouldUploadSnapshot([])).toBe(false);
    expect(shouldUploadSnapshot([{ type: "push" }])).toBe(true);
    expect(shouldUploadSnapshot([{ type: "escalate" }])).toBe(true);
    expect(shouldUploadSnapshot([{ type: "siren" }])).toBe(false);
  });
});

describe("snapshotPath", () => {
  it("builds the storage path", () => {
    expect(snapshotPath("h", "e", "image/png")).toBe("households/h/events/e/snapshot.png");
    expect(snapshotPath("h", "e", "image/jpeg")).toBe("households/h/events/e/snapshot.jpg");
  });
});

describe("uploadEventSnapshot", () => {
  it("does nothing for sound-only actions", async () => {
    const deps = { db: {} as Firestore, storage: {} as FirebaseStorage };
    const blob = new Blob(["x"], { type: "image/jpeg" });
    expect(await uploadEventSnapshot(deps, "h", "e", sound, blob)).toBeNull();
    expect(uploadBytes).not.toHaveBeenCalled();
    expect(updateDoc).not.toHaveBeenCalled();
  });
});

describe("snapshotPlaceholder", () => {
  const ev = (actions: Action[], ageMs: number | null, now: number) =>
    ({
      actions,
      createdAt: ageMs === null ? null : { toMillis: () => now - ageMs },
    }) as unknown as EventDoc;
  it("is uploading only for fresh push events", () => {
    const now = 1_000_000;
    expect(snapshotPlaceholder(ev([{ type: "push" }], 10_000, now), now)).toBe("uploading");
    expect(snapshotPlaceholder(ev([{ type: "push" }], 31_000, now), now)).toBe("stayed-home");
    expect(snapshotPlaceholder(ev(sound, 1_000, now), now)).toBe("stayed-home");
    expect(snapshotPlaceholder(ev([{ type: "push" }], null, now), now)).toBe("uploading");
  });
});

describe("loadSnapshot", () => {
  it("maps object-not-found to expired", async () => {
    vi.mocked(getBlob).mockRejectedValue({ code: "storage/object-not-found" });
    expect(await loadSnapshot({} as FirebaseStorage, "p")).toEqual({ kind: "expired" });
  });
  it("maps other errors to error", async () => {
    vi.mocked(getBlob).mockRejectedValue({ code: "storage/unauthorized", message: "nope" });
    expect(await loadSnapshot({} as FirebaseStorage, "p")).toEqual({
      kind: "error",
      message: "nope",
    });
  });
});
