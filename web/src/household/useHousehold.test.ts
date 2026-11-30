import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { User } from "firebase/auth";

vi.mock("../firebase/app", () => ({ db: {} }));
vi.mock("../demo/useDemo", () => ({ expireDemo: vi.fn(async () => {}) }));
vi.mock("./household", () => ({ resolveHousehold: vi.fn(), ensureProfile: vi.fn(async () => undefined), watchHousehold: vi.fn(() => () => {}) }));

import { resolveHousehold as ensureHousehold, watchHousehold, type Household } from "./household";
import { retryHousehold, useHousehold } from "./useHousehold";
import { expireDemo } from "../demo/useDemo";
import { DEFAULT_SETTINGS } from "../rules/model";

const user = (uid: string) => ({ uid, isAnonymous: false }) as User;
const hh = (uid: string): Household => ({ id: uid, myRole: "primary", ownerUid: uid, members: { [uid]: "primary" }, anonymous: false, settings: DEFAULT_SETTINGS });

function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

beforeEach(() => vi.clearAllMocks());

describe("useHousehold", () => {
  it("never shows the previous user's household after an account switch", async () => {
    const late = deferred<Household>();
    vi.mocked(ensureHousehold)
      .mockResolvedValueOnce(hh("u1"))
      .mockReturnValueOnce(late.promise);
    const seen: { uid: string; state: unknown }[] = [];
    const { result, rerender } = renderHook(
      ({ u }) => {
        const state = useHousehold(u);
        seen.push({ uid: u.uid, state });
        return state;
      },
      { initialProps: { u: user("u1") } },
    );
    await waitFor(() => expect(result.current.status).toBe("ready"));

    rerender({ u: user("u2") });
    // No render for u2 may carry u1's household, not even the first one before effects run.
    expect(seen.filter((s) => s.uid === "u2").map((s) => s.state)).not.toContainEqual({
      status: "ready",
      household: hh("u1"),
    });
    expect(result.current).toEqual({ status: "loading" });

    await act(async () => late.resolve(hh("u2")));
    expect(result.current).toEqual({ status: "ready", household: hh("u2") });
  });

  it("ignores a late result for a user who is no longer signed in", async () => {
    const slow = deferred<Household>();
    vi.mocked(ensureHousehold).mockReturnValueOnce(slow.promise).mockResolvedValueOnce(hh("u2"));
    const { result, rerender } = renderHook(({ u }) => useHousehold(u), { initialProps: { u: user("u1") } });
    rerender({ u: user("u2") });
    await waitFor(() => expect(result.current).toEqual({ status: "ready", household: hh("u2") }));
    await act(async () => slow.resolve(hh("u1")));
    expect(result.current).toEqual({ status: "ready", household: hh("u2") });
  });

  it("reports a failure as an error state", async () => {
    vi.mocked(ensureHousehold).mockRejectedValueOnce(new Error("denied"));
    const { result } = renderHook(() => useHousehold(user("u1")));
    await waitFor(() => expect(result.current).toEqual({ status: "error", kind: "other", message: "denied" }));
  });

  it("classifies the failure", async () => {
    vi.mocked(ensureHousehold).mockRejectedValueOnce({ code: "permission-denied", message: "nope" });
    const { result } = renderHook(() => useHousehold(user("u1")));
    await waitFor(() => expect(result.current).toMatchObject({ status: "error", kind: "denied" }));
  });

  it("retries in place and recovers", async () => {
    const second = deferred<Household>();
    vi.mocked(ensureHousehold)
      .mockRejectedValueOnce({ code: "unavailable", message: "offline" })
      .mockReturnValueOnce(second.promise);
    const { result } = renderHook(() => useHousehold(user("u1")));
    await waitFor(() => expect(result.current).toMatchObject({ status: "error", kind: "offline" }));

    act(() => retryHousehold());
    expect(result.current).toEqual({ status: "loading" });
    await act(async () => second.resolve(hh("u1")));
    expect(result.current).toEqual({ status: "ready", household: hh("u1") });
    expect(ensureHousehold).toHaveBeenCalledTimes(2);
  });

  it("retry re-runs every screen that shows the household", async () => {
    vi.mocked(ensureHousehold)
      .mockRejectedValueOnce(new Error("a"))
      .mockRejectedValueOnce(new Error("b"))
      .mockResolvedValue(hh("u1"));
    const a = renderHook(() => useHousehold(user("u1")));
    const b = renderHook(() => useHousehold(user("u1")));
    await waitFor(() => expect(b.result.current.status).toBe("error"));
    act(() => retryHousehold());
    await waitFor(() => expect(a.result.current.status).toBe("ready"));
    await waitFor(() => expect(b.result.current.status).toBe("ready"));
  });

  it("retries by itself when the browser comes back online", async () => {
    vi.mocked(ensureHousehold)
      .mockRejectedValueOnce({ code: "unavailable", message: "offline" })
      .mockResolvedValueOnce(hh("u1"));
    const { result } = renderHook(() => useHousehold(user("u1")));
    await waitFor(() => expect(result.current).toMatchObject({ status: "error", kind: "offline" }));
    act(() => {
      window.dispatchEvent(new Event("online"));
    });
    await waitFor(() => expect(result.current).toEqual({ status: "ready", household: hh("u1") }));
  });

  it("follows live changes to the household after it resolves (P43)", async () => {
    let push: (h: Household | null) => void = () => {};
    const stop = vi.fn();
    vi.mocked(watchHousehold).mockImplementation((_db, _hid, _uid, cb) => {
      push = cb;
      return stop;
    });
    vi.mocked(ensureHousehold).mockResolvedValueOnce(hh("u1"));
    const { result, unmount } = renderHook(() => useHousehold(user("u1")));
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(vi.mocked(watchHousehold).mock.calls[0].slice(1, 3)).toEqual(["u1", "u1"]);
    const changed = { ...hh("u1"), settings: { ...DEFAULT_SETTINGS, escalateAfterSec: 90 } };
    act(() => push(changed));
    expect(result.current).toEqual({ status: "ready", household: changed });
    unmount();
    expect(stop).toHaveBeenCalled();
  });

  it("removed from the household while watching: resolves again (P43)", async () => {
    let push: (h: Household | null) => void = () => {};
    vi.mocked(watchHousehold).mockImplementation((_db, _hid, _uid, cb) => {
      push = cb;
      return () => {};
    });
    vi.mocked(ensureHousehold).mockResolvedValueOnce(hh("u1")).mockResolvedValueOnce(hh("u1"));
    const { result } = renderHook(() => useHousehold(user("u1")));
    await waitFor(() => expect(result.current.status).toBe("ready"));
    act(() => push(null));
    await waitFor(() => expect(ensureHousehold).toHaveBeenCalledTimes(2));
  });
});

describe("a guest household that disappears (P82)", () => {
  const guest = (uid: string) => ({ uid, isAnonymous: true }) as User;
  const gone = async (u: User, household: Household, confirmed = true) => {
    vi.mocked(ensureHousehold).mockResolvedValue(household);
    let onChange!: (h: Household | null, gone?: true) => void;
    vi.mocked(watchHousehold).mockImplementation((_db, _hid, _uid, cb) => ((onChange = cb), () => {}));
    const { result } = renderHook(() => useHousehold(u));
    await waitFor(() => expect(result.current.status).toBe("ready"));
    await act(async () => (confirmed ? onChange(null, true) : onChange(null)));
  };

  it("a swept guest household ends the demo instead of being recreated", async () => {
    await gone(guest("g1"), { ...hh("g1"), anonymous: true });
    expect(expireDemo).toHaveBeenCalledTimes(1);
    expect(expireDemo).toHaveBeenCalledWith("g1");
    expect(ensureHousehold).toHaveBeenCalledTimes(1);
  });

  it("a guest whose listener is denied (not a confirmed delete) resolves again, keeping the demo", async () => {
    await gone(guest("g1"), { ...hh("g1"), anonymous: true }, false);
    expect(expireDemo).not.toHaveBeenCalled();
    await waitFor(() => expect(ensureHousehold).toHaveBeenCalledTimes(2));
  });

  it("a signed-in owner whose household vanishes still resolves again", async () => {
    await gone(user("u1"), hh("u1"));
    expect(expireDemo).not.toHaveBeenCalled();
    await waitFor(() => expect(ensureHousehold).toHaveBeenCalledTimes(2));
  });

  it("a guest who loses someone else's household resolves again", async () => {
    await gone(guest("g1"), { ...hh("other"), members: { other: "primary", g1: "secondary" } });
    expect(expireDemo).not.toHaveBeenCalled();
    await waitFor(() => expect(ensureHousehold).toHaveBeenCalledTimes(2));
  });
});
