// Priority queue for on-device checks (spec §5.3): one pending slot per camera, triggered
// frames ahead of heartbeats, cameras with a recent match first, stale frames dropped.
// P79: among equal rank the camera served longest ago goes first, and the caller decides
// which matches count as recent (not a match held only by its cooldown).

export const STALE_MS = 12_000;
export const RECENT_MATCH_MS = 120_000;
/** About one warm Nano check; well under STALE_MS, so a waiting frame is served before it goes stale. */
export const PROMOTE_MS = 6_000;

function lessThan(a: number[], b: number[]): boolean {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] < b[i];
  return false;
}

export type QueueItem<T> = { sourceId: string; reason: "motion" | "heartbeat"; at: number; payload: T };

/** `since`: when the slot was first queued; replacing the frame keeps it, so aging still works. */
type Slot<T> = { item: QueueItem<T>; seq: number; since: number };

const rank = (r: QueueItem<unknown>["reason"]) => (r === "motion" ? 0 : 1);

export class CheckQueue<T> {
  private slots = new Map<string, Slot<T>>();
  private lastMatch = new Map<string, number>();
  /** P79: sources whose matches are all held by cooldown: no priority, and their motion ranks as a heartbeat. */
  private held = new Set<string>();
  /** P79: when next() last handed out each source; never served counts as 0. */
  private lastServed = new Map<string, number>();
  private seq = 0;
  onDrop: (item: QueueItem<T>, why: "stale" | "cleared") => void = () => {};

  constructor(private readonly now: () => number) {}

  /** The newer frame replaces the source's pending one; the slot keeps the higher priority and its place. */
  push(item: QueueItem<T>): void {
    const cur = this.slots.get(item.sourceId);
    if (!cur) {
      this.slots.set(item.sourceId, { item, seq: this.seq++, since: this.now() });
      return;
    }
    const reason = rank(cur.item.reason) < rank(item.reason) ? cur.item.reason : item.reason;
    cur.item = { ...item, reason };
  }

  markMatch(sourceId: string, atMs: number): void {
    this.lastMatch.set(sourceId, atMs);
    this.held.delete(sourceId);
  }

  /**
   * P79: the source's matches are only held by cooldown now (an event already open), so it loses its
   * recent-match priority and its motion frames rank as heartbeats until its next real match.
   */
  forgetMatch(sourceId: string): void {
    this.lastMatch.delete(sourceId);
    this.held.add(sourceId);
  }

  /** `skip` (P79): sources the caller cannot run now (a check in flight); their slots stay queued. */
  next(skip?: (sourceId: string) => boolean): QueueItem<T> | null {
    const now = this.now();
    for (const [id, s] of this.slots) {
      if (now - s.item.at > STALE_MS) {
        this.slots.delete(id);
        this.onDrop(s.item, "stale");
      }
    }
    let best: Slot<T> | null = null;
    let bestKey: number[] | null = null;
    for (const s of this.slots.values()) {
      if (skip?.(s.item.sourceId)) continue;
      const m = this.lastMatch.get(s.item.sourceId);
      const recent = m !== undefined && now - m <= RECENT_MATCH_MS ? 0 : 1;
      // Aging: a frame that has waited PROMOTE_MS goes first (oldest first), so a camera
      // with constant motion and a match cannot starve a presence-only camera (live test).
      const promoted = now - s.since >= PROMOTE_MS;
      const served = this.lastServed.get(s.item.sourceId) ?? 0;
      const r = this.held.has(s.item.sourceId) ? rank("heartbeat") : rank(s.item.reason);
      const key = [promoted ? 0 : 1, promoted ? s.since : 0, r, recent, served, s.seq];
      if (!bestKey || lessThan(key, bestKey)) {
        best = s;
        bestKey = key;
      }
    }
    if (!best) return null;
    this.slots.delete(best.item.sourceId);
    this.lastServed.set(best.item.sourceId, now);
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
