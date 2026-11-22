import { describe, expect, it, vi } from "vitest";

const onSnapshot = vi.fn((..._args: unknown[]) => () => {});
vi.mock("firebase/firestore", async (orig) => ({
  ...(await orig<typeof import("firebase/firestore")>()),
  collection: vi.fn(() => ({})),
  query: vi.fn(() => ({})),
  orderBy: vi.fn(),
  limit: vi.fn(),
  onSnapshot: (...args: unknown[]) => onSnapshot(...args),
}));

const { watchEvents } = await import("./eventsRepo");

describe("watchEvents onError", () => {
  it("passes onError to onSnapshot as the error callback", () => {
    const onError = vi.fn();
    watchEvents({} as never, "h1", () => {}, { onError });
    const errCb = onSnapshot.mock.calls[0][2] as (e: Error) => void;
    errCb(new Error("permission-denied"));
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ message: "permission-denied" }));
  });
});
