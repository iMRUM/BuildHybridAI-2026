import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { User } from "firebase/auth";

vi.mock("../firebase/app", () => ({ db: {} }));
vi.mock("./household", () => ({ resolveHousehold: vi.fn(), ensureProfile: vi.fn(async () => undefined) }));

import { resolveHousehold as ensureHousehold, type Household } from "./household";
import { retryHousehold, useHousehold } from "./useHousehold";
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
});
