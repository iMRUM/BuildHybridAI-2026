import { StrictMode, type ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { emptySnapshot, type HubRouter } from "./routerPort";
import { useOwnedRouter } from "./useHubRouter";

function makeRouter() {
  const r: HubRouter & { stopped: boolean } = {
    stopped: false,
    snapshot: () => emptySnapshot({ state: "available" }),
    subscribe: () => () => {},
    attach() {},
    detach() {},
    stop() {
      r.stopped = true;
    },
  };
  return r;
}

describe("useOwnedRouter", () => {
  it("survives StrictMode's mount/unmount/mount with a live router, and stops it on unmount", async () => {
    const made: ReturnType<typeof makeRouter>[] = [];
    const factory = vi.fn(() => {
      const r = makeRouter();
      made.push(r);
      return r;
    });
    const wrapper = ({ children }: { children: ReactNode }) => <StrictMode>{children}</StrictMode>;
    const { result, unmount } = renderHook(() => useOwnedRouter(factory, "u1"), { wrapper });
    await waitFor(() => expect(result.current).not.toBeNull());
    expect((result.current as ReturnType<typeof makeRouter>).stopped).toBe(false);
    unmount();
    expect(made.every((r) => r.stopped)).toBe(true);
  });
});
