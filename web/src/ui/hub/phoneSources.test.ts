import { describe, expect, it, vi } from "vitest";
import { isWebRtcSource } from "../../sources/webrtc";
import { canPairPhone, phoneDeps, registerPhoneSources } from "./phoneSources";

const doc = { id: "s1", name: "Porch", room: "Porch", kind: "webrtc", modalities: ["video", "audio"] } as never;

describe("phone sources wiring", () => {
  it("canAnswer reads the router state at call time", () => {
    const routerState = { current: "running" };
    const deps = phoneDeps({ db: {} as never, uid: "u1", routerState, signaling: vi.fn(() => ({}) as never) })(doc);
    expect(deps.canAnswer()).toBe(true);
    routerState.current = "locked";
    expect(deps.canAnswer()).toBe(false);
    routerState.current = "running";
    expect(deps.canAnswer()).toBe(true);
  });
  it("passes the ICE servers source through to each phone source", () => {
    const iceServers = async () => [{ urls: "turn:h" }];
    const deps = phoneDeps({ db: {} as never, uid: "u1", routerState: { current: "" }, signaling: () => ({}) as never, iceServers })(doc);
    expect(deps.iceServers).toBe(iceServers);
  });
  it("warms the ICE servers once on registration, so a cold function never delays answering a phone", () => {
    const iceServers = vi.fn(async () => [{ urls: "turn:h" }]);
    registerPhoneSources({ registerKind: vi.fn() } as never, {
      db: {} as never,
      uid: "u1",
      routerState: { current: "" },
      signaling: () => ({}) as never,
      iceServers,
    });
    expect(iceServers).toHaveBeenCalledTimes(1);
  });
  it("signals on this household and source", () => {
    const signaling = vi.fn(() => ({}) as never);
    phoneDeps({ db: "db" as never, uid: "u1", routerState: { current: "" }, signaling })(doc);
    expect(signaling).toHaveBeenCalledWith("db", "u1", "s1");
  });
  it("registers the webrtc kind, building phone sources", () => {
    const registerKind = vi.fn();
    registerPhoneSources({ registerKind } as never, { db: {} as never, uid: "u1", routerState: { current: "" }, signaling: () => ({}) as never });
    expect(registerKind).toHaveBeenCalledWith("webrtc", expect.any(Function));
    expect(isWebRtcSource(registerKind.mock.calls[0][1](doc))).toBe(true);
  });
  it("a guest household cannot pair a phone", () => {
    expect(canPairPhone({ anonymous: true })).toBe(false);
    expect(canPairPhone({ anonymous: false })).toBe(true);
  });
});
