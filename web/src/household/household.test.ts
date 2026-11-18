import { beforeEach, describe, expect, it, vi } from "vitest";

const SENTINEL = { __serverTimestamp: true };

vi.mock("firebase/firestore", () => ({
  doc: vi.fn((_db: unknown, path: string) => ({ path })),
  getDoc: vi.fn(),
  setDoc: vi.fn(async () => undefined),
  updateDoc: vi.fn(async () => undefined),
  serverTimestamp: vi.fn(() => SENTINEL),
}));

import { getDoc, setDoc, updateDoc } from "firebase/firestore";
import type { Firestore } from "firebase/firestore";
import { DEFAULT_SETTINGS } from "../rules/model";
import { ensureHousehold, normaliseRole, saveMemberProfile, updateSettings } from "./household";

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
      { ownerUid: "u1", members: { u1: "primary" }, anonymous: false, createdAt: SENTINEL },
    );
    expect(h).toEqual({ ownerUid: "u1", members: { u1: "primary" }, anonymous: false, settings: DEFAULT_SETTINGS });
  });

  it("flags an anonymous owner", async () => {
    vi.mocked(getDoc).mockResolvedValue(missing as never);
    await ensureHousehold(db, { uid: "g1", isAnonymous: true });
    expect(vi.mocked(setDoc).mock.calls[0][1]).toMatchObject({ anonymous: true });
  });

  it("returns an existing legacy household without writing, owner read as primary", async () => {
    const data = { ownerUid: "u1", members: { u1: "owner", s1: "secondary" }, anonymous: false, createdAt: 1 };
    vi.mocked(getDoc).mockResolvedValue({ exists: () => true, data: () => data } as never);
    const h = await ensureHousehold(db, { uid: "u1", isAnonymous: false });
    expect(setDoc).not.toHaveBeenCalled();
    expect(h).toEqual({
      ownerUid: "u1",
      members: { u1: "primary", s1: "secondary" },
      anonymous: false,
      settings: DEFAULT_SETTINGS,
    });
  });

  it("merges stored settings over the defaults", async () => {
    const data = { ownerUid: "u1", members: { u1: "primary" }, anonymous: false, settings: { unattendedWindowSec: 300 } };
    vi.mocked(getDoc).mockResolvedValue({ exists: () => true, data: () => data } as never);
    const h = await ensureHousehold(db, { uid: "u1", isAnonymous: false });
    expect(h.settings).toEqual({ unattendedWindowSec: 300, escalateAfterSec: 60 });
  });

  it("returns the household when a concurrent create won the race", async () => {
    const data = { ownerUid: "u1", members: { u1: "primary" }, anonymous: false, createdAt: 1 };
    vi.mocked(getDoc)
      .mockResolvedValueOnce(missing as never)
      .mockResolvedValueOnce({ exists: () => true, data: () => data } as never);
    vi.mocked(setDoc).mockRejectedValueOnce({ code: "permission-denied" });
    const h = await ensureHousehold(db, { uid: "u1", isAnonymous: false });
    expect(h).toEqual({ ownerUid: "u1", members: { u1: "primary" }, anonymous: false, settings: DEFAULT_SETTINGS });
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

describe("normaliseRole", () => {
  it("reads legacy owner as primary and rejects unknown roles", () => {
    expect(normaliseRole("owner")).toBe("primary");
    expect(normaliseRole("primary")).toBe("primary");
    expect(normaliseRole("secondary")).toBe("secondary");
    expect(normaliseRole("admin")).toBeNull();
  });
});

describe("updateSettings", () => {
  it("writes only the changed settings as dotted keys", async () => {
    await updateSettings(db, "h1", { unattendedWindowSec: 300 });
    expect(updateDoc).toHaveBeenCalledWith({ path: "households/h1" }, { "settings.unattendedWindowSec": 300 });
  });
});

describe("saveMemberProfile", () => {
  it("writes the caller's profile with a server timestamp", async () => {
    await saveMemberProfile(db, "h1", "u2", { displayName: "Sam", email: null });
    expect(setDoc).toHaveBeenCalledWith(
      { path: "households/h1/members/u2" },
      { displayName: "Sam", email: null, updatedAt: SENTINEL },
    );
  });
});
