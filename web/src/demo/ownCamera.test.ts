import { describe, expect, it, vi } from "vitest";
import { cameraGranted, hasCamera, openOwnCamera } from "./ownCamera";

const dev = (kind: MediaDeviceKind) => ({ kind, deviceId: "", label: "", groupId: "" }) as MediaDeviceInfo;
const media = (devices: MediaDeviceInfo[] | Error, gum: MediaDevices["getUserMedia"] = vi.fn()) =>
  ({
    enumerateDevices: vi.fn(async () => {
      if (devices instanceof Error) throw devices;
      return devices;
    }),
    getUserMedia: gum,
  }) as unknown as MediaDevices;
const stream = (deviceId: string) =>
  ({ getVideoTracks: () => [{ getSettings: () => ({ deviceId }), stop: vi.fn() }], getTracks: () => [] }) as unknown as MediaStream;

describe("hasCamera (P125)", () => {
  it("is true when the device lists a camera, without asking for permission", async () => {
    const md = media([dev("audioinput"), dev("videoinput")]);
    expect(await hasCamera(md)).toBe(true);
    expect(md.getUserMedia).not.toHaveBeenCalled();
  });
  it("is false with only a microphone", async () => {
    expect(await hasCamera(media([dev("audioinput")]))).toBe(false);
  });
  it("is false when listing fails", async () => {
    expect(await hasCamera(media(new Error("blocked")))).toBe(false);
  });
  it("is false without the media API (a phone on plain http)", async () => {
    expect(await hasCamera(undefined)).toBe(false);
  });
});

describe("openOwnCamera (P125)", () => {
  it("asks for the back camera first and returns the stream and its device", async () => {
    const s = stream("cam-back");
    const gum = vi.fn(async () => s);
    expect(await openOwnCamera(media([], gum))).toEqual({ stream: s, deviceId: "cam-back" });
    expect(gum).toHaveBeenCalledWith({ video: { facingMode: "environment" } });
  });
  it("falls back to any camera when the back one can't be had", async () => {
    const s = stream("cam-1");
    const gum = vi.fn().mockRejectedValueOnce(new Error("OverconstrainedError")).mockResolvedValueOnce(s);
    expect(await openOwnCamera(media([], gum))).toEqual({ stream: s, deviceId: "cam-1" });
    expect(gum).toHaveBeenLastCalledWith({ video: true });
  });
  it("rejects when the guest blocks the camera", async () => {
    const gum = vi.fn(async () => Promise.reject(new DOMException("denied", "NotAllowedError")));
    await expect(openOwnCamera(media([], gum))).rejects.toThrow();
  });
});

describe("cameraGranted (P125)", () => {
  it("is true only when the camera permission is already granted", async () => {
    const perms = (state: string) => ({ query: vi.fn(async () => ({ state })) }) as unknown as Permissions;
    expect(await cameraGranted(perms("granted"))).toBe(true);
    expect(await cameraGranted(perms("prompt"))).toBe(false);
    expect(await cameraGranted({ query: vi.fn(async () => Promise.reject(new TypeError("camera"))) } as unknown as Permissions)).toBe(false);
    expect(await cameraGranted(undefined)).toBe(false);
  });
});
