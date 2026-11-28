import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useIdleDim } from "./useIdleDim";

describe("useIdleDim (P78 night light)", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("dims after 30 s untouched, not before", () => {
    const { result } = renderHook(() => useIdleDim(true, "live"));
    act(() => vi.advanceTimersByTime(29_000));
    expect(result.current.dimmed).toBe(false);
    act(() => vi.advanceTimersByTime(1_000));
    expect(result.current.dimmed).toBe(true);
  });

  it("wake() and a touch undim and restart the 30 s", () => {
    const { result } = renderHook(() => useIdleDim(true, "live"));
    act(() => vi.advanceTimersByTime(30_000));
    act(() => result.current.wake());
    expect(result.current.dimmed).toBe(false);
    act(() => vi.advanceTimersByTime(29_000));
    expect(result.current.dimmed).toBe(false);
    act(() => vi.advanceTimersByTime(1_000));
    expect(result.current.dimmed).toBe(true);
  });

  it("a touch before it dims restarts the 30 s; while dimmed only wake() wakes it (final review I3)", () => {
    const { result } = renderHook(() => useIdleDim(true, "live"));
    act(() => vi.advanceTimersByTime(20_000));
    act(() => void document.dispatchEvent(new Event("pointerdown")));
    act(() => vi.advanceTimersByTime(20_000));
    expect(result.current.dimmed).toBe(false);
    act(() => vi.advanceTimersByTime(10_000));
    expect(result.current.dimmed).toBe(true);
    // The overlay takes the whole tap (its click calls wake), so the tap can't land on Stop beneath it.
    act(() => void document.dispatchEvent(new Event("pointerdown")));
    expect(result.current.dimmed).toBe(true);
    act(() => result.current.wake());
    expect(result.current.dimmed).toBe(false);
  });

  it("a new wake key (a status change) wakes it", () => {
    const { result, rerender } = renderHook(({ k }) => useIdleDim(true, k), { initialProps: { k: "live" } });
    act(() => vi.advanceTimersByTime(30_000));
    expect(result.current.dimmed).toBe(true);
    rerender({ k: "reconnecting" });
    expect(result.current.dimmed).toBe(false);
  });

  it("never dims while inactive", () => {
    const { result } = renderHook(() => useIdleDim(false, "idle"));
    act(() => vi.advanceTimersByTime(120_000));
    expect(result.current.dimmed).toBe(false);
  });
});
