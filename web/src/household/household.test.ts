import { beforeEach, describe, expect, it, vi } from "vitest";

const SENTINEL = { __serverTimestamp: true };

vi.mock("firebase/firestore", () => ({
  doc: vi.fn((_db: unknown, path: string) => ({ path })),
  getDoc: vi.fn(),
  setDoc: vi.fn(async () => undefined),
  updateDoc: vi.fn(async () => undefined),
  serverTimestamp: vi.fn(() => SENTINEL),
  onSnapshot: vi.fn(),
}));

import { getDoc, onSnapshot, setDoc, updateDoc } from "firebase/firestore";
import type { Firestore } from "firebase/firestore";
import { DEFAULT_SETTINGS } from "../rules/model";
import { ensureHousehold, ensureProfile, normaliseRole, resolveHousehold, saveMemberProfile, setEmailAlerts, updateSettings, watchHousehold } from "./household";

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
    expect(h).toEqual({ id: "u1", myRole: "primary", ownerUid: "u1", members: { u1: "primary" }, anonymous: false, settings: DEFAULT_SETTINGS });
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
      id: "u1",
      myRole: "primary",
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
    expect(h).toEqual({ id: "u1", myRole: "primary", ownerUid: "u1", members: { u1: "primary" }, anonymous: false, settings: DEFAULT_SETTINGS });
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
    await saveMemberProfile(db, "h1", "u2", { displayName: "Sam" });
    expect(setDoc).toHaveBeenCalledWith({ path: "households/h1/members/u2" }, { displayName: "Sam", updatedAt: SENTINEL });
  });
});

describe("setEmailAlerts", () => {
  it("updates only the opt-in and the timestamp, keeping the name", async () => {
    await setEmailAlerts(db, "h1", "u2", true);
    expect(updateDoc).toHaveBeenCalledWith({ path: "households/h1/members/u2" }, { emailAlerts: true, updatedAt: SENTINEL });
  });
});

const snap = (data: Record<string, unknown> | undefined) => ({ exists: () => data !== undefined, data: () => data });
const denied = Object.assign(new Error("denied"), { code: "permission-denied" });

describe("resolveHousehold", () => {
  const joined = { ownerUid: "o", members: { o: "primary", s: "secondary" }, anonymous: false };

  it("returns the joined household with my role", async () => {
    vi.mocked(getDoc)
      .mockResolvedValueOnce(snap({ householdId: "o", role: "secondary" }) as never)
      .mockResolvedValueOnce(snap(joined) as never);
    const h = await resolveHousehold(db, { uid: "s", isAnonymous: false });
    expect(h).toMatchObject({ id: "o", myRole: "secondary", ownerUid: "o" });
    expect(setDoc).not.toHaveBeenCalled();
  });

  it("falls back to the own household without a users doc", async () => {
    vi.mocked(getDoc)
      .mockResolvedValueOnce(snap(undefined) as never)
      .mockResolvedValueOnce(snap({ ownerUid: "s", members: { s: "primary" }, anonymous: false }) as never);
    const h = await resolveHousehold(db, { uid: "s", isAnonymous: false });
    expect(h).toMatchObject({ id: "s", myRole: "primary" });
  });

  it("falls back when the joined household is permission-denied", async () => {
    vi.mocked(getDoc)
      .mockResolvedValueOnce(snap({ householdId: "o" }) as never)
      .mockRejectedValueOnce(denied)
      .mockResolvedValueOnce(snap({ ownerUid: "s", members: { s: "primary" }, anonymous: false }) as never);
    const h = await resolveHousehold(db, { uid: "s", isAnonymous: false });
    expect(h.id).toBe("s");
  });

  it("falls back when the users doc read is permission-denied", async () => {
    vi.mocked(getDoc)
      .mockRejectedValueOnce(denied)
      .mockResolvedValueOnce(snap({ ownerUid: "s", members: { s: "primary" }, anonymous: false }) as never);
    const h = await resolveHousehold(db, { uid: "s", isAnonymous: false });
    expect(h).toMatchObject({ id: "s", myRole: "primary" });
  });

  it("propagates other errors on the users doc read", async () => {
    const offline = Object.assign(new Error("offline"), { code: "unavailable" });
    vi.mocked(getDoc).mockRejectedValueOnce(offline);
    await expect(resolveHousehold(db, { uid: "s", isAnonymous: false })).rejects.toBe(offline);
  });

  it("falls back when not a member of the joined household", async () => {
    vi.mocked(getDoc)
      .mockResolvedValueOnce(snap({ householdId: "o" }) as never)
      .mockResolvedValueOnce(snap({ ownerUid: "o", members: { o: "primary" }, anonymous: false }) as never)
      .mockResolvedValueOnce(snap({ ownerUid: "s", members: { s: "primary" }, anonymous: false }) as never);
    const h = await resolveHousehold(db, { uid: "s", isAnonymous: false });
    expect(h.id).toBe("s");
  });

  it("propagates other errors such as offline", async () => {
    const offline = Object.assign(new Error("offline"), { code: "unavailable" });
    vi.mocked(getDoc).mockResolvedValueOnce(snap({ householdId: "o" }) as never).mockRejectedValueOnce(offline);
    await expect(resolveHousehold(db, { uid: "s", isAnonymous: false })).rejects.toBe(offline);
  });
});

describe("ensureProfile", () => {
  it("writes a trimmed name when no profile exists", async () => {
    vi.mocked(getDoc).mockResolvedValue(snap(undefined) as never);
    await ensureProfile(db, "h", { uid: "u", displayName: "x".repeat(80), isAnonymous: false });
    expect(setDoc).toHaveBeenCalledWith({ path: "households/h/members/u" }, { displayName: "x".repeat(60), updatedAt: SENTINEL });
  });
  it("uses Guest or Member when there is no name", async () => {
    vi.mocked(getDoc).mockResolvedValue(snap(undefined) as never);
    await ensureProfile(db, "h", { uid: "u", displayName: null, isAnonymous: true });
    await ensureProfile(db, "h", { uid: "u", displayName: "", isAnonymous: false });
    expect(vi.mocked(setDoc).mock.calls[0][1]).toMatchObject({ displayName: "Guest" });
    expect(vi.mocked(setDoc).mock.calls[1][1]).toMatchObject({ displayName: "Member" });
  });
  it("does nothing when a profile exists", async () => {
    vi.mocked(getDoc).mockResolvedValue(snap({ displayName: "A" }) as never);
    await ensureProfile(db, "h", { uid: "u", displayName: "B", isAnonymous: false });
    expect(setDoc).not.toHaveBeenCalled();
  });
});

describe("watchHousehold (P43 final review)", () => {
  type Next = (snap: unknown) => void;
  type Err = (e: unknown) => void;
  const listen = () => {
    let next: Next = () => {};
    let err: Err = () => {};
    vi.mocked(onSnapshot).mockImplementation(((_ref: unknown, n: Next, e: Err) => {
      next = n;
      err = e;
      return () => {};
    }) as never);
    const onChange = vi.fn();
    watchHousehold({} as Firestore, "o", "s", onChange);
    return { next: (s: unknown) => next(s), err: (e: unknown) => err(e), onChange };
  };
  const snap = (members: Record<string, string>) => ({ exists: () => true, data: () => ({ ownerUid: "o", members, anonymous: false }) });

  it("follows the member's role", () => {
    const l = listen();
    l.next(snap({ o: "primary", s: "secondary" }));
    expect(l.onChange.mock.calls[0][0]).toMatchObject({ id: "o", myRole: "secondary" });
  });
  it("no longer a member: null", () => {
    const l = listen();
    l.next(snap({ o: "primary" }));
    expect(l.onChange).toHaveBeenCalledWith(null);
  });
  it("access revoked (the rules end the listener with permission-denied): null, so the app resolves again", () => {
    const l = listen();
    l.err({ code: "permission-denied" });
    expect(l.onChange).toHaveBeenCalledWith(null);
  });
  it("P82: a doc the server says is gone is reported as gone", () => {
    const l = listen();
    l.next({ exists: () => false, metadata: { fromCache: false } });
    expect(l.onChange).toHaveBeenCalledWith(null, true);
  });
  it("P82: a missing doc from the cache only, or permission-denied, is not reported as gone", () => {
    const l = listen();
    l.next({ exists: () => false, metadata: { fromCache: true } });
    l.err({ code: "permission-denied" });
    expect(l.onChange.mock.calls).toEqual([[null], [null]]);
  });
  it("other listener errors (offline) keep the household on screen", () => {
    const l = listen();
    l.err({ code: "unavailable" });
    expect(l.onChange).not.toHaveBeenCalled();
  });
});

