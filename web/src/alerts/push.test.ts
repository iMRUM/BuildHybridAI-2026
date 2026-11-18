import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getDoc = vi.fn();
const setDoc = vi.fn();
const updateDoc = vi.fn();
vi.mock("firebase/firestore", () => ({
  doc: (_db: unknown, ...segs: string[]) => ({ path: segs.join("/") }),
  getDoc: (ref: unknown) => getDoc(ref),
  setDoc: (ref: unknown, data: unknown) => setDoc(ref, data),
  updateDoc: (ref: unknown, data: unknown) => updateDoc(ref, data),
  serverTimestamp: () => "SERVER_TS",
}));
vi.mock("firebase/messaging", () => ({ getToken: vi.fn() }));
vi.mock("../firebase/app", () => ({ db: {}, getMessagingIfSupported: vi.fn() }));

import { getToken } from "firebase/messaging";
import { getMessagingIfSupported } from "../firebase/app";
import { enablePush, pushSupport, refreshPush, registerDevice, tokenId } from "./push";

const sw = {} as ServiceWorkerContainer;
const N = (permission: NotificationPermission) => ({ permission }) as unknown as typeof Notification;

describe("pushSupport", () => {
  it("is unsupported without Notification", () => {
    expect(pushSupport({ Notification: undefined, serviceWorker: sw, messagingSupported: true })).toBe("unsupported");
  });
  it("is unsupported without messaging support", () => {
    expect(pushSupport({ Notification: N("default"), serviceWorker: sw, messagingSupported: false })).toBe("unsupported");
  });
  it("is unsupported without a service worker", () => {
    expect(pushSupport({ Notification: N("default"), serviceWorker: undefined, messagingSupported: true })).toBe("unsupported");
  });
  it.each(["denied", "default", "granted"] as const)("maps %s", (p) => {
    expect(pushSupport({ Notification: N(p), serviceWorker: sw, messagingSupported: true })).toBe(p);
  });
});

describe("tokenId", () => {
  it("is the SHA-256 hex", async () => {
    expect(await tokenId("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
});

describe("registerDevice", () => {
  beforeEach(() => vi.clearAllMocks());
  it("creates once then updates", async () => {
    getDoc.mockResolvedValueOnce({ exists: () => false }).mockResolvedValueOnce({ exists: () => true });
    await registerDevice({} as never, "h", "u", "abc", "UA");
    await registerDevice({} as never, "h", "u", "abc", "UA");
    const path = "households/h/members/u/devices/ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";
    expect(setDoc).toHaveBeenCalledTimes(1);
    expect(updateDoc).toHaveBeenCalledTimes(1);
    expect(setDoc.mock.calls[0][0]).toEqual({ path });
    expect(updateDoc.mock.calls[0][0]).toEqual({ path });
    expect(setDoc.mock.calls[0][1]).toEqual({ token: "abc", userAgent: "UA", createdAt: "SERVER_TS", updatedAt: "SERVER_TS" });
    expect(updateDoc.mock.calls[0][1]).toEqual({ token: "abc", userAgent: "UA", updatedAt: "SERVER_TS" });
  });
  it("truncates the user agent to 300", async () => {
    getDoc.mockResolvedValueOnce({ exists: () => false });
    await registerDevice({} as never, "h", "u", "abc", "x".repeat(500));
    expect((setDoc.mock.calls[0][1] as { userAgent: string }).userAgent).toHaveLength(300);
  });
});

describe("enablePush / refreshPush", () => {
  const register = vi.fn(async () => ({}));
  const requestPermission = vi.fn();
  function env(permission: NotificationPermission) {
    vi.stubGlobal("Notification", { permission, requestPermission });
    Object.defineProperty(navigator, "serviceWorker", { value: { register }, configurable: true });
  }
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getMessagingIfSupported).mockResolvedValue({} as never);
    getDoc.mockResolvedValue({ exists: () => false });
    vi.mocked(getToken).mockResolvedValue("tok");
  });
  afterEach(() => vi.unstubAllGlobals());

  it("is unsupported when messaging is null", async () => {
    env("default");
    vi.mocked(getMessagingIfSupported).mockResolvedValue(null);
    expect(await enablePush("h", "u")).toBe("unsupported");
    expect(requestPermission).not.toHaveBeenCalled();
  });
  it("returns denied without fetching a token", async () => {
    env("default");
    requestPermission.mockResolvedValue("denied");
    expect(await enablePush("h", "u")).toBe("denied");
    expect(getToken).not.toHaveBeenCalled();
    expect(setDoc).not.toHaveBeenCalled();
  });
  it("registers the device when granted", async () => {
    env("default");
    requestPermission.mockResolvedValue("granted");
    expect(await enablePush("h", "u")).toBe("granted");
    expect(getToken).toHaveBeenCalledTimes(1);
    expect(setDoc).toHaveBeenCalledTimes(1);
  });
  it("throws on an empty token and writes nothing", async () => {
    env("default");
    requestPermission.mockResolvedValue("granted");
    vi.mocked(getToken).mockResolvedValue("");
    await expect(enablePush("h", "u")).rejects.toThrow("No push token");
    expect(setDoc).not.toHaveBeenCalled();
  });
  it("refresh gets a token then registers without prompting", async () => {
    env("granted");
    expect(await refreshPush("h", "u")).toBe("granted");
    expect(requestPermission).not.toHaveBeenCalled();
    expect(getToken).toHaveBeenCalledTimes(1);
    expect(setDoc).toHaveBeenCalledTimes(1);
  });
  it("refresh throws on an empty token", async () => {
    env("granted");
    vi.mocked(getToken).mockResolvedValue("");
    await expect(refreshPush("h", "u")).rejects.toThrow("No push token");
  });
  it("refresh does nothing when permission is not granted", async () => {
    env("default");
    expect(await refreshPush("h", "u")).toBe("default");
    expect(getToken).not.toHaveBeenCalled();
  });
});
