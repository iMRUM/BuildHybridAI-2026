import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useChecklistStatus } from "./checklistStore";

beforeEach(() => localStorage.clear());

describe("useChecklistStatus", () => {
  it("default open", () => {
    const { result } = renderHook(() => useChecklistStatus("u1"));
    expect(result.current[0]).toBe("open");
  });

  it("skip persists per uid", () => {
    const first = renderHook(() => useChecklistStatus("u1"));
    act(() => first.result.current[1]("skipped"));
    expect(first.result.current[0]).toBe("skipped");
    expect(renderHook(() => useChecklistStatus("u1")).result.current[0]).toBe("skipped");
    expect(renderHook(() => useChecklistStatus("u2")).result.current[0]).toBe("open");
  });

  it("a localStorage getter that throws (site data blocked) does not crash", () => {
    const spy = vi.spyOn(window, "localStorage", "get").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError");
    });
    try {
      const { result } = renderHook(() => useChecklistStatus("u1"));
      expect(result.current[0]).toBe("open");
      act(() => result.current[1]("skipped"));
      expect(result.current[0]).toBe("skipped");
    } finally {
      spy.mockRestore();
    }
  });

  it("storage failure falls back to memory", () => {
    const broken = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("quota");
      },
    } as unknown as Storage;
    const { result } = renderHook(() => useChecklistStatus("u1", broken));
    expect(result.current[0]).toBe("open");
    act(() => result.current[1]("skipped"));
    expect(result.current[0]).toBe("skipped");
  });
});
