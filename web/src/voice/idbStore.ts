// IndexedDB clip store. Every failure degrades to "not stored": speech still works from memory.
import type { ClipStore } from "./cache";

const DB = "hearthguard-speech";
const STORE = "clips";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export function idbStore(): ClipStore {
  let db: Promise<IDBDatabase> | null = null;
  const getDb = () => {
    db ??= open();
    db.catch(() => (db = null));
    return db;
  };
  const run = <T>(mode: IDBTransactionMode, op: (s: IDBObjectStore) => IDBRequest<T>) =>
    getDb().then(
      (d) =>
        new Promise<T>((resolve, reject) => {
          const req = op(d.transaction(STORE, mode).objectStore(STORE));
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => reject(req.error);
        }),
    );
  return {
    async get(key) {
      try {
        const v = await run<unknown>("readonly", (s) => s.get(key));
        return v instanceof Uint8Array ? v : v instanceof ArrayBuffer ? new Uint8Array(v) : null;
      } catch {
        return null;
      }
    },
    async put(key, bytes) {
      try {
        await run("readwrite", (s) => s.put(bytes, key));
      } catch {
        // storage unavailable: memory only
      }
    },
  };
}
