import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { makeIceServers } from "./iceServers";
import { DEFAULT_ICE_SERVERS, parseIceServers } from "./signaling";

describe("parseIceServers", () => {
  it("uses public STUN when nothing is configured", () => {
    expect(parseIceServers(undefined)).toEqual(DEFAULT_ICE_SERVERS);
    expect(parseIceServers("  ")).toEqual(DEFAULT_ICE_SERVERS);
  });

  it("takes a JSON list of ICE servers", () => {
    const raw = '[{"urls":"turn:localhost:3478?transport=tcp","username":"dev","credential":"dev"}]';
    expect(parseIceServers(raw)).toEqual([{ urls: "turn:localhost:3478?transport=tcp", username: "dev", credential: "dev" }]);
  });

  it("falls back to public STUN on bad JSON or a non-list", () => {
    expect(parseIceServers("not json")).toEqual(DEFAULT_ICE_SERVERS);
    expect(parseIceServers('{"urls":"stun:x"}')).toEqual(DEFAULT_ICE_SERVERS);
    expect(parseIceServers('[{"nope":1}]')).toEqual(DEFAULT_ICE_SERVERS);
  });
});

describe("makeIceServers", () => {
  const fetched = [{ urls: "stun:s" }, { urls: ["turn:h:3478?transport=udp"], username: "u", credential: "c" }];

  it("override wins and the callable is never called", async () => {
    const fetch = vi.fn();
    const get = makeIceServers({ override: '[{"urls":"turn:x"}]', fetch });
    expect(await get()).toEqual([{ urls: "turn:x" }]);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("an invalid override is ignored and the callable is used", async () => {
    const fetch = vi.fn(async () => ({ iceServers: fetched, expiresAt: Date.now() + 3_600_000 }));
    expect(await makeIceServers({ override: "not json", fetch })()).toEqual(fetched);
  });

  it("fetches and caches", async () => {
    const fetch = vi.fn(async () => ({ iceServers: fetched, expiresAt: 1_000_000 + 3_600_000 }));
    const get = makeIceServers({ fetch, now: () => 1_000_000 });
    expect(await Promise.all([get(), get()])).toEqual([fetched, fetched]);
    expect(await get()).toEqual(fetched);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("refetches within 5 min of expiry", async () => {
    let t = 0;
    const fetch = vi.fn(async () => ({ iceServers: fetched, expiresAt: 600_000 }));
    const get = makeIceServers({ fetch, now: () => t });
    await get();
    t = 299_999;
    await get();
    expect(fetch).toHaveBeenCalledTimes(1);
    t = 300_001;
    await get();
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  describe("with fake timers", () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it("times out to the public STUN fallback after 10 s, then tries again", async () => {
      const fetch = vi.fn(() => new Promise<never>(() => {}));
      const get = makeIceServers({ fetch });
      let result: RTCIceServer[] | null = null;
      void get().then((r) => (result = r));
      await vi.advanceTimersByTimeAsync(9_999);
      expect(result).toBeNull();
      await vi.advanceTimersByTimeAsync(1);
      expect(result).toEqual(DEFAULT_ICE_SERVERS);
      void get();
      expect(fetch).toHaveBeenCalledTimes(2);
    });
  });

  it("an error falls back to public STUN", async () => {
    const get = makeIceServers({ fetch: () => Promise.reject(new Error("offline")) });
    expect(await get()).toEqual(DEFAULT_ICE_SERVERS);
  });

  it("with no override and no callable, public STUN", async () => {
    expect(await makeIceServers({})()).toEqual(DEFAULT_ICE_SERVERS);
  });
});
