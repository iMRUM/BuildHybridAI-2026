import { beforeEach, describe, expect, it, vi } from "vitest";

const SENTINEL = { __serverTimestamp: true };

vi.mock("firebase/firestore", () => ({
  doc: vi.fn((_db: unknown, path: string) => ({ path })),
  getDoc: vi.fn(),
  setDoc: vi.fn(async () => undefined),
  serverTimestamp: vi.fn(() => SENTINEL),
}));

import { getDoc, setDoc } from "firebase/firestore";
import type { Firestore } from "firebase/firestore";
import { ensureHousehold } from "./household";

const db = {} as Firestore;
const missing = { exists: () => false, data: () => undefined };

beforeEach(() => vi.clearAllMocks());

describe("ensureHousehold", () => {
  it("creates the household when it is missing", async () => {
    vi.mocked(getDoc).mockResolvedValue(missing as never);
    const h = await ensureHousehold(db, { uid: "u1", isAnonymous: false });
    expect(setDoc).toHaveBeenCalledTimes(1);
    expect(setDoc).toHaveBeenCalledWith(
      { path: "households/u1" },
      { ownerUid: "u1", members: { u1: "owner" }, anonymous: false, createdAt: SENTINEL },
    );
    expect(h).toEqual({ ownerUid: "u1", members: { u1: "owner" }, anonymous: false });
  });

  it("flags an anonymous owner", async () => {
    vi.mocked(getDoc).mockResolvedValue(missing as never);
    await ensureHousehold(db, { uid: "g1", isAnonymous: true });
    expect(vi.mocked(setDoc).mock.calls[0][1]).toMatchObject({ anonymous: true });
  });

  it("returns an existing household without writing", async () => {
    const data = { ownerUid: "u1", members: { u1: "owner" }, anonymous: false, createdAt: 1 };
    vi.mocked(getDoc).mockResolvedValue({ exists: () => true, data: () => data } as never);
    const h = await ensureHousehold(db, { uid: "u1", isAnonymous: false });
    expect(setDoc).not.toHaveBeenCalled();
    expect(h).toEqual({ ownerUid: "u1", members: { u1: "owner" }, anonymous: false });
  });

  it("returns the household when a concurrent create won the race", async () => {
    const data = { ownerUid: "u1", members: { u1: "owner" }, anonymous: false, createdAt: 1 };
    vi.mocked(getDoc)
      .mockResolvedValueOnce(missing as never)
      .mockResolvedValueOnce({ exists: () => true, data: () => data } as never);
    vi.mocked(setDoc).mockRejectedValueOnce({ code: "permission-denied" });
    const h = await ensureHousehold(db, { uid: "u1", isAnonymous: false });
    expect(h).toEqual({ ownerUid: "u1", members: { u1: "owner" }, anonymous: false });
  });

  it("rethrows a create failure when the household still does not exist", async () => {
    vi.mocked(getDoc).mockResolvedValue(missing as never);
    const err = { code: "permission-denied" };
    vi.mocked(setDoc).mockRejectedValueOnce(err);
    await expect(ensureHousehold(db, { uid: "u1", isAnonymous: false })).rejects.toBe(err);
  });

  it("passes a read failure through", async () => {
    const err = new Error("permission-denied");
    vi.mocked(getDoc).mockRejectedValue(err);
    await expect(ensureHousehold(db, { uid: "u1", isAnonymous: false })).rejects.toBe(err);
  });
});
