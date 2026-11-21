// Finished sweep configs survive a reload (P46): kept in localStorage, falling back to memory.
import type { SweepRecord } from "./sweep";

export const SWEEP_KEY = "hearthguard.p46.sweep";

export function createSweepStore(storage: Pick<Storage, "getItem" | "setItem"> | null, key = SWEEP_KEY) {
  let mem: SweepRecord[] = [];
  const read = (): SweepRecord[] => {
    if (!storage) return mem;
    try {
      const v: unknown = JSON.parse(storage.getItem(key) ?? "[]");
      return Array.isArray(v) ? (v as SweepRecord[]) : [];
    } catch {
      return [];
    }
  };
  const write = (rs: SweepRecord[]) => {
    mem = rs;
    try {
      storage?.setItem(key, JSON.stringify(rs));
    } catch {
      // Quota full or storage blocked: keep the in-memory copy (and the JSON download).
      storage = null;
    }
  };
  return {
    list: read,
    save(r: SweepRecord) {
      write([...read().filter((x) => !(x.config.label === r.config.label && x.date === r.date)), r]);
    },
    clear: () => write([]),
  };
}
