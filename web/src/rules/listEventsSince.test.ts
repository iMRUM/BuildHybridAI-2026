import { Timestamp } from "firebase/firestore";
import { describe, expect, it, vi } from "vitest";

const where = vi.fn();
const limit = vi.fn();
const getDocs = vi.fn(async (..._a: unknown[]) => ({ docs: [{ id: "e1", data: () => ({ room: "Kitchen" }) }] }));
vi.mock("firebase/firestore", async (orig) => ({
  ...(await orig<typeof import("firebase/firestore")>()),
  collection: vi.fn(() => ({})),
  query: vi.fn(() => ({})),
  orderBy: vi.fn(),
  where: (...a: unknown[]) => where(...a),
  limit: (...a: unknown[]) => limit(...a),
  getDocs: (...a: unknown[]) => getDocs(...a),
}));

const { listEventsSince } = await import("./eventsRepo");

describe("listEventsSince", () => {
  it("queries createdAt >= since, newest first, limited to 500", async () => {
    const out = await listEventsSince({} as never, "h1", 1_000_000);
    expect(where).toHaveBeenCalledWith("createdAt", ">=", Timestamp.fromMillis(1_000_000));
    expect(limit).toHaveBeenCalledWith(500);
    expect(out).toEqual([{ id: "e1", room: "Kitchen" }]);
  });
});
