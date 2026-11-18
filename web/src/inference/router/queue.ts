// Priority queue for on-device checks (spec §5.3): one pending slot per camera, triggered
// frames ahead of heartbeats, cameras with a recent match first, stale frames dropped.

export const STALE_MS = 12_000;
export const RECENT_MATCH_MS = 120_000;

export type QueueItem<T> = { sourceId: string; reason: "motion" | "heartbeat"; at: number; payload: T };

type Slot<T> = { item: QueueItem<T>; seq: number };

const rank = (r: QueueItem<unknown>["reason"]) => (r === "motion" ? 0 : 1);

export class CheckQueue<T> {
  private slots = new Map<string, Slot<T>>();
  private lastMatch = new Map<string, number>();
  private seq = 0;
  onDrop: (item: QueueItem<T>, why: "stale" | "cleared") => void = () => {};

  constructor(private readonly now: () => number) {}

  /** The newer frame replaces the source's pending one; the slot keeps the higher priority and its place. */
  push(item: QueueItem<T>): void {
    const cur = this.slots.get(item.sourceId);
    if (!cur) {
      this.slots.set(item.sourceId, { item, seq: this.seq++ });
      return;
    }
    const reason = rank(cur.item.reason) < rank(item.reason) ? cur.item.reason : item.reason;
    cur.item = { ...item, reason };
  }

  markMatch(sourceId: string, atMs: number): void {
    this.lastMatch.set(sourceId, atMs);
  }

  next(): QueueItem<T> | null {
    const now = this.now();
    for (const [id, s] of this.slots) {
      if (now - s.item.at > STALE_MS) {
        this.slots.delete(id);
        this.onDrop(s.item, "stale");
      }
    }
    let best: Slot<T> | null = null;
    let bestKey: [number, number, number] | null = null;
    for (const s of this.slots.values()) {
      const m = this.lastMatch.get(s.item.sourceId);
      const recent = m !== undefined && now - m <= RECENT_MATCH_MS ? 0 : 1;
      const key: [number, number, number] = [rank(s.item.reason), recent, s.seq];
      if (!bestKey || key[0] < bestKey[0] || (key[0] === bestKey[0] && (key[1] < bestKey[1] || (key[1] === bestKey[1] && key[2] < bestKey[2])))) {
        best = s;
        bestKey = key;
      }
    }
    if (!best) return null;
    this.slots.delete(best.item.sourceId);
    return best.item;
  }

  clear(): void {
    const items = [...this.slots.values()].map((s) => s.item);
    this.slots.clear();
    for (const i of items) this.onDrop(i, "cleared");
  }

  size(): number {
    return this.slots.size;
  }
}
