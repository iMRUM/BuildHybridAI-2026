import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useDeferredAction } from "./useDeferredAction";

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
});

describe("useDeferredAction (P43 undo)", () => {
  it("commits after the delay", () => {
    const commit = vi.fn(async () => {});
    const { result } = renderHook(() => useDeferredAction(8000));
    act(() => result.current.schedule("s", "Removed Dana.", commit));
    expect(result.current.pending).toEqual({ id: "s", label: "Removed Dana." });
    act(() => vi.advanceTimersByTime(7999));
    expect(commit).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1));
    expect(commit).toHaveBeenCalledTimes(1);
    expect(result.current.pending).toBeNull();
  });

  it("undo before the delay never commits", () => {
    const commit = vi.fn(async () => {});
    const { result } = renderHook(() => useDeferredAction(8000));
    act(() => result.current.schedule("s", "Removed Dana.", commit));
    act(() => result.current.undo());
    act(() => vi.advanceTimersByTime(20_000));
    expect(commit).not.toHaveBeenCalled();
    expect(result.current.pending).toBeNull();
  });

  it("commits at once when the page is hidden, so a revoke is never lost", () => {
    const commit = vi.fn(async () => {});
    const { result } = renderHook(() => useDeferredAction(8000));
    act(() => result.current.schedule("i1", "Revoked the invite.", commit));
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(commit).toHaveBeenCalledTimes(1);
    act(() => vi.advanceTimersByTime(20_000));
    expect(commit).toHaveBeenCalledTimes(1);
  });

  it("commits at once on pagehide", () => {
    const commit = vi.fn(async () => {});
    const { result } = renderHook(() => useDeferredAction(8000));
    act(() => result.current.schedule("s", "Removed Dana.", commit));
    act(() => {
      window.dispatchEvent(new Event("pagehide"));
    });
    expect(commit).toHaveBeenCalledTimes(1);
  });

  it("scheduling a second action commits the first", () => {
    const first = vi.fn(async () => {});
    const second = vi.fn(async () => {});
    const { result } = renderHook(() => useDeferredAction(8000));
    act(() => result.current.schedule("a", "Removed A.", first));
    act(() => result.current.schedule("b", "Removed B.", second));
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).not.toHaveBeenCalled();
    expect(result.current.pending).toEqual({ id: "b", label: "Removed B." });
  });

  it("leaving the screen commits what is pending", () => {
    const commit = vi.fn(async () => {});
    const { result, unmount } = renderHook(() => useDeferredAction(8000));
    act(() => result.current.schedule("s", "Removed Dana.", commit));
    unmount();
    expect(commit).toHaveBeenCalledTimes(1);
  });
});
