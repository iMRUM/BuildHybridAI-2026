import { describe, expect, it, vi } from "vitest";

vi.mock("./routerAdapter", () => ({
  createRouterAdapter: vi.fn(({ hid }: { hid: string }) => ({ adapterFor: hid, stop() {} })),
}));

import { isFake } from "./fakeRouter";
import { createRouterAdapter } from "./routerAdapter";
import { pickRouter } from "./useHubRouter";

describe("pickRouter", () => {
  it("uses P08's router (via the adapter) for the household", () => {
    const r = pickRouter("", "u1");
    expect(createRouterAdapter).toHaveBeenCalledWith({ hid: "u1" });
    expect(r).toMatchObject({ adapterFor: "u1" });
  });
  it("?fakeRouter gives the fake in dev builds", () => {
    const r = pickRouter("?fakeRouter=1", "u1");
    expect(isFake(r)).toBe(true);
    r.stop();
  });
});
