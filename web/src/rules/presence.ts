import { roomKey, type PresenceDoc } from "./model";

export const PRESENCE_SAVE_INTERVAL_MS = 15_000;

type RoomState = {
  room: string; // display label, as last seen
  lastPersonSeenAt: number | null;
  lastSourceId: string | null;
  saved?: { at: number; lastPersonSeenAt: number | null };
};

/**
 * "Last person seen" per room, across all of the room's cameras (spec §5.2).
 * A `personPresent: false` from one camera never clears a sighting from another.
 */
export class PresenceTracker {
  private rooms = new Map<string, RoomState>();

  constructor(private readonly startedAtMs: number) {}

  observe(room: string, sourceId: string, personPresent: boolean, atMs: number): void {
    if (!personPresent) return;
    const key = roomKey(room);
    const cur = this.rooms.get(key);
    if (cur && cur.lastPersonSeenAt !== null && cur.lastPersonSeenAt > atMs) return;
    this.rooms.set(key, { ...cur, room, lastPersonSeenAt: atMs, lastSourceId: sourceId });
  }

  lastSeen(room: string): number | null {
    return this.rooms.get(roomKey(room))?.lastPersonSeenAt ?? null;
  }

  /** Nobody seen for windowSec. A never-seen room counts from when the tracker started. */
  isUnattended(room: string, atMs: number, windowSec: number): boolean {
    const since = this.lastSeen(room) ?? this.startedAtMs;
    return atMs - since >= windowSec * 1000;
  }

  /** Load saved docs (hub reload). A newer live sighting wins over a saved one. */
  restore(docs: PresenceDoc[]): void {
    for (const d of docs) {
      const key = roomKey(d.room);
      const cur = this.rooms.get(key);
      if (cur && (cur.lastPersonSeenAt ?? -Infinity) >= (d.lastPersonSeenAt ?? -Infinity)) continue;
      // Already in Firestore: counts as saved, and the next change may save at once.
      this.rooms.set(key, {
        room: d.room,
        lastPersonSeenAt: d.lastPersonSeenAt,
        lastSourceId: d.lastSourceId,
        saved: { at: -Infinity, lastPersonSeenAt: d.lastPersonSeenAt },
      });
    }
  }

  /** Rooms to write now: never saved, or changed and (first sighting or 15 s since the last save). */
  dirtyRooms(atMs: number): PresenceDoc[] {
    const out: PresenceDoc[] = [];
    for (const s of this.rooms.values()) {
      const dirty =
        !s.saved ||
        (s.lastPersonSeenAt !== s.saved.lastPersonSeenAt &&
          (s.saved.lastPersonSeenAt === null || atMs - s.saved.at >= PRESENCE_SAVE_INTERVAL_MS));
      if (dirty) out.push({ room: s.room, lastPersonSeenAt: s.lastPersonSeenAt, lastSourceId: s.lastSourceId });
    }
    return out;
  }

  markSaved(rooms: string[], atMs: number): void {
    for (const r of rooms) {
      const s = this.rooms.get(roomKey(r));
      if (s) s.saved = { at: atMs, lastPersonSeenAt: s.lastPersonSeenAt };
    }
  }
}
