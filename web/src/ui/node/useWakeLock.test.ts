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

  it("releases the lock on unmount", async () => {
    const release = vi.fn(async () => {});
    const { doc } = fakeDoc();
    const nav = navWith(async () => ({ release }));
    const { result, unmount } = renderHook(() => useWakeLock(true, nav, doc));
    await waitFor(() => expect(result.current.state).toBe("on"));
    unmount();
    expect(release).toHaveBeenCalledTimes(1);
  });

  it("releases a sentinel that resolves after unmount", async () => {
    const release = vi.fn(async () => {});
    let resolve: (s: { release(): Promise<void> }) => void = () => {};
    const nav = navWith(() => new Promise((r) => (resolve = r)));
    const { doc } = fakeDoc();
    const { unmount } = renderHook(() => useWakeLock(true, nav, doc));
    unmount();
    await act(async () => resolve({ release }));
    expect(release).toHaveBeenCalledTimes(1);
  });

  it("goes off when the system releases the lock, and re-requests on visible", async () => {
    let fire: () => void = () => {};
    const request = vi.fn(async () => ({
      release: async () => {},
      addEventListener: (_: string, cb: () => void) => (fire = cb),
    }));
    const { doc, set } = fakeDoc();
    const nav = navWith(request as never);
    const { result } = renderHook(() => useWakeLock(true, nav, doc));
    await waitFor(() => expect(result.current.state).toBe("on"));
    act(() => fire());
    expect(result.current.state).toBe("off");
    act(() => set("visible"));
    await waitFor(() => expect(request).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(result.current.state).toBe("on"));
  });

  it("does not stack requests while one is in flight, and releases the replaced sentinel", async () => {
    const release = vi.fn(async () => {});
    const request = vi.fn(() => new Promise<{ release(): Promise<void> }>(() => {}));
    const { doc, set } = fakeDoc();
    renderHook(() => useWakeLock(true, navWith(request), doc));
    act(() => set("visible"));
    expect(request).toHaveBeenCalledTimes(1);

    const ok = vi.fn(async () => ({ release }));
    const nav2 = navWith(ok);
    const d2 = fakeDoc();
    const { result } = renderHook(() => useWakeLock(true, nav2, d2.doc));
    await waitFor(() => expect(result.current.state).toBe("on"));
    act(() => d2.set("visible"));
    await waitFor(() => expect(ok).toHaveBeenCalledTimes(2));
    expect(release).toHaveBeenCalledTimes(1);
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
