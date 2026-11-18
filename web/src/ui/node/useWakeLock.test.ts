import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useWakeLock } from "./useWakeLock";

function fakeDoc() {
  const ls = new Set<() => void>();
  const doc = {
    visibilityState: "visible" as DocumentVisibilityState,
    addEventListener: (_: string, cb: () => void) => ls.add(cb),
    removeEventListener: (_: string, cb: () => void) => ls.delete(cb),
  };
  const set = (v: DocumentVisibilityState) => {
    doc.visibilityState = v;
    ls.forEach((cb) => cb());
  };
  return { doc: doc as unknown as Document, set };
}

const navWith = (request: () => Promise<{ release(): Promise<void> }>) => ({ wakeLock: { request } }) as unknown as Navigator;

describe("useWakeLock", () => {
  it("requests the screen lock when active and releases when it stops", async () => {
    const release = vi.fn(async () => {});
    const request = vi.fn(async () => ({ release }));
    const { doc } = fakeDoc();
    const nav = navWith(request);
    const { result, rerender } = renderHook(({ a }) => useWakeLock(a, nav, doc), { initialProps: { a: true } });
    await waitFor(() => expect(result.current.state).toBe("on"));
    expect(request).toHaveBeenCalledWith("screen");
    rerender({ a: false });
    expect(release).toHaveBeenCalled();
    expect(result.current.state).toBe("off");
  });

  it("does not request while inactive", () => {
    const request = vi.fn(async () => ({ release: async () => {} }));
    const { doc } = fakeDoc();
    const nav = navWith(request);
    const { result } = renderHook(() => useWakeLock(false, nav, doc));
    expect(request).not.toHaveBeenCalled();
    expect(result.current.state).toBe("off");
  });

  it("requests again when the page goes hidden then visible", async () => {
    const request = vi.fn(async () => ({ release: async () => {} }));
    const { doc, set } = fakeDoc();
    const nav = navWith(request);
    const { result } = renderHook(() => useWakeLock(true, nav, doc));
    await waitFor(() => expect(result.current.state).toBe("on"));
    act(() => set("hidden"));
    expect(request).toHaveBeenCalledTimes(1);
    act(() => set("visible"));
    await waitFor(() => expect(request).toHaveBeenCalledTimes(2));
  });

  it("reports unsupported without navigator.wakeLock", () => {
    const { doc } = fakeDoc();
    const nav = {} as Navigator;
    const { result } = renderHook(() => useWakeLock(true, nav, doc));
    expect(result.current.state).toBe("unsupported");
  });

  it("reports denied when the request rejects", async () => {
    const { doc } = fakeDoc();
    const nav = navWith(async () => Promise.reject(new Error("no")));
    const { result } = renderHook(() => useWakeLock(true, nav, doc));
    await waitFor(() => expect(result.current.state).toBe("denied"));
  });
});
