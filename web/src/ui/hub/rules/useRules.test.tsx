import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { BUILTINS } from "../../../rules/builtins";
import type { Rule } from "../../../rules/model";
import type { watchRules } from "../../../rules/rulesRepo";
import { useRules } from "./useRules";

vi.mock("../../../firebase/app", () => ({ db: {} }));

function fakeWatch() {
  const subs: { cb: (r: Rule[]) => void; onError?: (e: Error) => void }[] = [];
  const watch = vi.fn((_db: unknown, _hid: string, cb: (r: Rule[]) => void, onError?: (e: Error) => void) => {
    subs.push({ cb, onError });
    return () => {};
  }) as unknown as typeof watchRules;
  return { watch, subs };
}

describe("useRules", () => {
  it("goes from loading to ready with the watched rules", () => {
    const { watch, subs } = fakeWatch();
    const { result } = renderHook(() => useRules("h", watch));
    expect(result.current.status).toBe("loading");
    act(() => subs[0].cb([...BUILTINS]));
    expect(result.current).toEqual({ status: "ready", rules: BUILTINS });
  });

  it("reports a watch error and re-subscribes on retry", () => {
    const { watch, subs } = fakeWatch();
    const { result } = renderHook(() => useRules("h", watch));
    act(() => subs[0].onError?.(new Error("denied")));
    expect(result.current).toMatchObject({ status: "error", message: "denied" });
    act(() => {
      if (result.current.status === "error") result.current.retry();
    });
    expect(watch).toHaveBeenCalledTimes(2);
    expect(result.current.status).toBe("loading");
  });
});
