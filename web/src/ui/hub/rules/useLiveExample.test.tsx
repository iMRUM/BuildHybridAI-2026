import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FIXED_EXAMPLE, formatExample, LIVE_EXAMPLE_MS, useLiveExample } from "./useLiveExample";

type R = { sourceName: string; scene: string } | null;
const kitchen = { sourceName: "Kitchen cam", scene: "A mug on the kitchen counter" };
const tick = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

describe("useLiveExample (P85)", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("formats the scene with the camera's name", () => {
    expect(LIVE_EXAMPLE_MS).toBe(6000);
    expect(FIXED_EXAMPLE).toBe("Tell me if the dog gets on the sofa…");
    expect(formatExample(kitchen)).toBe("Kitchen cam: a mug on the kitchen counter");
  });

  it("keeps acronyms and 'I' as Nano wrote them", () => {
    expect(formatExample({ sourceName: "Hall cam", scene: "TV on the wall" })).toBe("Hall cam: TV on the wall");
    expect(formatExample({ sourceName: "Hall cam", scene: "I see a coat rack" })).toBe("Hall cam: I see a coat rack");
    expect(formatExample({ sourceName: "Hall cam", scene: "Person by the door" })).toBe("Hall cam: person by the door");
  });

  it("is the fixed example without a source", () => {
    const { result } = renderHook(() => useLiveExample(undefined, true));
    expect(result.current).toBe(FIXED_EXAMPLE);
  });

  it("asks at once, then every 6 s", async () => {
    const fetch = vi.fn(async (): Promise<R> => kitchen);
    const { result } = renderHook(() => useLiveExample(fetch, true));
    await tick(0);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(result.current).toBe("Kitchen cam: a mug on the kitchen counter");
    fetch.mockResolvedValueOnce({ sourceName: "Hall cam", scene: "Shoes by the door" });
    await tick(LIVE_EXAMPLE_MS - 1);
    expect(fetch).toHaveBeenCalledTimes(1);
    await tick(1);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(result.current).toBe("Hall cam: shoes by the door");
  });

  it("never has two calls in flight when one is slow", async () => {
    let release!: (r: R) => void;
    const fetch = vi.fn(() => new Promise<R>((r) => (release = r)));
    renderHook(() => useLiveExample(fetch, true));
    await tick(20_000);
    expect(fetch).toHaveBeenCalledTimes(1);
    await act(async () => release(kitchen));
    await tick(LIVE_EXAMPLE_MS);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("keeps the last text when a call returns null", async () => {
    const fetch = vi.fn(async (): Promise<R> => null);
    const { result } = renderHook(() => useLiveExample(fetch, true));
    await tick(0);
    expect(result.current).toBe(FIXED_EXAMPLE);
    fetch.mockResolvedValueOnce(kitchen);
    await tick(LIVE_EXAMPLE_MS);
    await tick(LIVE_EXAMPLE_MS);
    expect(result.current).toBe("Kitchen cam: a mug on the kitchen counter");
  });

  it("stops when inactive and ignores a late answer", async () => {
    let release!: (r: R) => void;
    const fetch = vi.fn(() => new Promise<R>((r) => (release = r)));
    const { result, rerender } = renderHook(({ on }) => useLiveExample(fetch, on), { initialProps: { on: true } });
    await tick(0);
    rerender({ on: false });
    await act(async () => release(kitchen));
    expect(result.current).toBe(FIXED_EXAMPLE);
    await tick(30_000);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("clears its timer on unmount", async () => {
    const fetch = vi.fn(async (): Promise<R> => kitchen);
    const { unmount } = renderHook(() => useLiveExample(fetch, true));
    await tick(0);
    unmount();
    await tick(30_000);
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
