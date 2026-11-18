import { describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import type { EventDoc, Rule } from "../../rules/model";
import { useEvents, useRuleIndex } from "./useEvents";
import { event, rule } from "./fixtures.test-util";

function fakeWatch() {
  const subs: { cb: (e: EventDoc[]) => void; onError?: (e: Error) => void; unsub: ReturnType<typeof vi.fn> }[] = [];
  const watch = vi.fn((_db: unknown, _hid: string, cb: (e: EventDoc[]) => void, opts?: { onError?: (e: Error) => void }) => {
    const unsub = vi.fn();
    subs.push({ cb, onError: opts?.onError, unsub });
    return unsub;
  });
  return { watch, subs };
}

describe("useEvents", () => {
  it("is loading, then ready with events", () => {
    const { watch, subs } = fakeWatch();
    const { result } = renderHook(() => useEvents("h1", watch as never));
    expect(result.current.status).toBe("loading");
    act(() => subs[0].cb([event()]));
    expect(result.current).toEqual({ status: "ready", events: [event()] });
    expect(watch.mock.calls[0][3]).toMatchObject({ limit: 50 });
  });

  it("goes to error and retry re-subscribes", () => {
    const { watch, subs } = fakeWatch();
    const { result } = renderHook(() => useEvents("h1", watch as never));
    act(() => subs[0].onError!(new Error("permission-denied")));
    expect(result.current).toMatchObject({ status: "error", message: "permission-denied" });
    act(() => (result.current as { retry: () => void }).retry());
    expect(watch).toHaveBeenCalledTimes(2);
    expect(subs[0].unsub).toHaveBeenCalled();
    expect(result.current.status).toBe("loading");
  });

  it("unsubscribes on unmount", () => {
    const { watch, subs } = fakeWatch();
    const { unmount } = renderHook(() => useEvents("h1", watch as never));
    unmount();
    expect(subs[0].unsub).toHaveBeenCalled();
  });
});

describe("useRuleIndex", () => {
  it("maps rules by id and unsubscribes on unmount", () => {
    let cb: (r: Rule[]) => void = () => {};
    const unsub = vi.fn();
    const watch = vi.fn((_db: unknown, _hid: string, c: (r: Rule[]) => void) => {
      cb = c;
      return unsub;
    });
    const { result, unmount } = renderHook(() => useRuleIndex("h1", watch as never));
    expect(result.current.size).toBe(0);
    act(() => cb([rule({ id: "a" }), rule({ id: "b" })]));
    expect([...result.current.keys()]).toEqual(["a", "b"]);
    unmount();
    expect(unsub).toHaveBeenCalled();
  });
});
