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
      expect(await get()).toEqual(DEFAULT_ICE_SERVERS); // within 60 s of the failure: no new call
      expect(fetch).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(60_000);
      void get();
      expect(fetch).toHaveBeenCalledTimes(2);
    });
  });

  describe("stale-while-revalidate and negative cache (P30)", () => {
    const A = [{ urls: "turn:a" }];
    const B = [{ urls: "turn:b" }];
    const held = () => {
      let resolve!: (v: { iceServers: RTCIceServer[]; expiresAt: number }) => void;
      let reject!: (e: unknown) => void;
      const p = new Promise<{ iceServers: RTCIceServer[]; expiresAt: number }>((res, rej) => ((resolve = res), (reject = rej)));
      return { p, resolve, reject };
    };
    beforeEach(() => vi.spyOn(console, "warn").mockImplementation(() => {}));
    afterEach(() => vi.restoreAllMocks());

    it("returns stale-but-valid servers at once and refreshes in the background", async () => {
      let t = 0;
      const second = held();
      const fetch = vi
        .fn()
        .mockResolvedValueOnce({ iceServers: A, expiresAt: 600_000 })
        .mockReturnValueOnce(second.p);
      const get = makeIceServers({ fetch, now: () => t });
      expect(await get()).toEqual(A);
      t = 300_001;
      expect(await get()).toEqual(A); // resolves although the refresh is still pending
      expect(fetch).toHaveBeenCalledTimes(2);
      second.resolve({ iceServers: B, expiresAt: 2_000_000 });
      await second.p;
      await Promise.resolve();
      expect(await get()).toEqual(B);
      expect(fetch).toHaveBeenCalledTimes(2);
    });

    it("a failed background refresh keeps the stale servers until they expire", async () => {
      let t = 0;
      const fetch = vi
        .fn()
        .mockResolvedValueOnce({ iceServers: A, expiresAt: 600_000 })
        .mockRejectedValue(new Error("offline"));
      const get = makeIceServers({ fetch, now: () => t });
      await get();
      t = 300_001;
      expect(await get()).toEqual(A);
      await new Promise((r) => setTimeout(r, 0));
      t = 599_999;
      expect(await get()).toEqual(A);
      t = 600_000;
      expect(await get()).toEqual(DEFAULT_ICE_SERVERS);
    });

    it("does not retry the callable within 60 s of a failure", async () => {
      let t = 0;
      const fetch = vi.fn(() => Promise.reject(new Error("offline")));
      const get = makeIceServers({ fetch, now: () => t });
      expect(await get()).toEqual(DEFAULT_ICE_SERVERS);
      expect(fetch).toHaveBeenCalledTimes(1);
      t = 59_999;
      expect(await get()).toEqual(DEFAULT_ICE_SERVERS);
      expect(fetch).toHaveBeenCalledTimes(1);
      t = 60_000;
      await get();
      expect(fetch).toHaveBeenCalledTimes(2);
    });

    it("an expired cache during the failure window returns STUN without calling", async () => {
      let t = 0;
      const fetch = vi
        .fn()
        .mockResolvedValueOnce({ iceServers: A, expiresAt: 100_000 })
        .mockRejectedValue(new Error("offline"));
      const get = makeIceServers({ fetch, now: () => t, marginMs: 0 });
      await get();
      t = 100_000;
      expect(await get()).toEqual(DEFAULT_ICE_SERVERS);
      t = 100_001;
      expect(await get()).toEqual(DEFAULT_ICE_SERVERS);
      expect(fetch).toHaveBeenCalledTimes(2);
    });

    it("warns once per failure window, never debug", async () => {
      let t = 0;
      const debug = vi.spyOn(console, "debug").mockImplementation(() => {});
      const get = makeIceServers({ fetch: () => Promise.reject(new Error("offline")), now: () => t });
      await get();
      t = 10;
      await get();
      t = 60_000;
      await get();
      expect(console.warn).toHaveBeenCalledTimes(2);
      expect(debug).not.toHaveBeenCalled();
    });

    it("a success after the failure window clears it", async () => {
      let t = 0;
      const fetch = vi
        .fn()
        .mockRejectedValueOnce(new Error("offline"))
        .mockResolvedValueOnce({ iceServers: A, expiresAt: 10_000_000 });
      const get = makeIceServers({ fetch, now: () => t });
      await get();
      t = 60_000;
      expect(await get()).toEqual(A);
      t = 60_001;
      expect(await get()).toEqual(A);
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
