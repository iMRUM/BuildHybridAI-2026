import { describe, expect, it, vi } from "vitest";
import { CheckQueue, PROMOTE_MS, RECENT_MATCH_MS, STALE_MS, type QueueItem } from "./queue";

const item = (sourceId: string, reason: "motion" | "heartbeat", at: number): QueueItem<string> => ({
  sourceId,
  reason,
  at,
  payload: `${sourceId}@${at}`,
});

function setup(start = 0) {
  let t = start;
  const q = new CheckQueue<string>(() => t);
  return { q, set: (v: number) => (t = v) };
}

describe("CheckQueue", () => {
  it("motion goes before heartbeat", () => {
    const { q } = setup();
    q.push(item("A", "heartbeat", 0));
    q.push(item("B", "motion", 0));
    expect(q.next()?.sourceId).toBe("B");
    expect(q.next()?.sourceId).toBe("A");
    expect(q.next()).toBeNull();
  });

  it("newer frame replaces the pending one from the same source and keeps motion priority", () => {
    const { q } = setup();
    q.push(item("A", "motion", 1));
    q.push(item("A", "heartbeat", 2));
    expect(q.size()).toBe(1);
    const n = q.next();
    expect(n?.reason).toBe("motion");
    expect(n?.at).toBe(2);
    expect(n?.payload).toBe("A@2");
  });

  it("recent-match source goes first within a priority", () => {
    const { q, set } = setup(1000);
    q.push(item("A", "heartbeat", 1000));
    q.push(item("B", "heartbeat", 1000));
    q.markMatch("B", 1000);
    expect(q.next()?.sourceId).toBe("B");
    q.push(item("B", "heartbeat", 1000 + RECENT_MATCH_MS + 1));
    set(1000 + RECENT_MATCH_MS + 1);
    q.push(item("A", "heartbeat", 1000 + RECENT_MATCH_MS + 1));
    // A's slot was enqueued first (still pending from before) and B's match is no longer recent.
    expect(q.next()?.sourceId).toBe("A");
  });

  it("a frame waiting PROMOTE_MS or more goes first, so a busy camera cannot starve a quiet one", () => {
    const { q, set } = setup(0);
    q.push(item("quiet", "heartbeat", 0)); // presence-only camera
    q.markMatch("fire", 0);
    set(PROMOTE_MS - 1);
    q.push(item("fire", "motion", PROMOTE_MS - 1));
    expect(q.next()?.sourceId).toBe("fire"); // not yet promoted
    set(PROMOTE_MS);
    q.push(item("fire", "motion", PROMOTE_MS));
    expect(q.next()?.sourceId).toBe("quiet");
  });

  it("aging counts from when a slot was first queued, so a camera that keeps moving still gets its turn", () => {
    const { q, set } = setup(0);
    q.markMatch("fire", 0);
    const served: string[] = [];
    for (let t = 0; t <= 12_000; t += 3_000) {
      set(t);
      q.push(item("fire", "motion", t));
      q.push(item("cook", "motion", t)); // the presence camera also refreshes every 3 s
      if (t % 6_000 === 0) served.push(q.next()!.sourceId); // the worker frees up every 6 s
    }
    expect(served).toContain("cook");
  });

  it("least recently served goes first among equal rank (P79)", () => {
    const { q, set } = setup(1000);
    q.push(item("A", "heartbeat", 1000));
    q.push(item("B", "heartbeat", 1000));
    expect(q.next()?.sourceId).toBe("A");
    set(2000);
    expect(q.next()?.sourceId).toBe("B");
    set(3000);
    q.push(item("B", "heartbeat", 3000)); // B now has the lower seq
    q.push(item("A", "heartbeat", 3000));
    expect(q.next()?.sourceId).toBe("A"); // A was served longer ago
  });

  it("next skips sources the caller excludes and keeps their slot (P79)", () => {
    const { q } = setup();
    q.push(item("A", "motion", 0));
    q.push(item("B", "heartbeat", 0));
    expect(q.next((id) => id === "A")?.sourceId).toBe("B");
    expect(q.size()).toBe(1);
    expect(q.next()?.sourceId).toBe("A");
  });

  it("stale items are dropped and reported", () => {
    const { q, set } = setup();
    const onDrop = vi.fn();
    q.onDrop = onDrop;
    q.push(item("A", "motion", 0));
    set(STALE_MS + 1);
    expect(q.next()).toBeNull();
    expect(onDrop).toHaveBeenCalledWith(expect.objectContaining({ sourceId: "A" }), "stale");
    expect(q.size()).toBe(0);
  });

  it("an item exactly STALE_MS old is still served", () => {
    const { q, set } = setup();
    q.push(item("A", "motion", 0));
    set(STALE_MS);
    expect(q.next()?.sourceId).toBe("A");
  });

  it('clear drops all with "cleared"', () => {
    const { q } = setup();
    const onDrop = vi.fn();
    q.onDrop = onDrop;
    q.push(item("A", "motion", 0));
    q.push(item("B", "heartbeat", 0));
    q.clear();
    expect(q.size()).toBe(0);
    expect(onDrop).toHaveBeenCalledTimes(2);
    expect(onDrop).toHaveBeenCalledWith(expect.anything(), "cleared");
  });
});
