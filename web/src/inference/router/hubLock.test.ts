import { describe, expect, it } from "vitest";
import { acquireHubLock } from "./hubLock";

/** A tiny LockManager: one holder per name; waiters queue until release or until their signal aborts. */
function fakeLocks() {
  const held = new Set<string>();
  const waiters = new Map<string, (() => void)[]>();
  const release = (name: string) => {
    held.delete(name);
    waiters.get(name)?.shift()?.();
  };
  return {
    held,
    async request(name: string, opts: { signal?: AbortSignal }, cb: (lock: object | null) => Promise<void>) {
      if (held.has(name)) {
        await new Promise<void>((resolve, reject) => {
          const list = waiters.get(name) ?? [];
          waiters.set(name, list);
          const go = () => resolve();
          list.push(go);
          opts.signal?.addEventListener("abort", () => {
            list.splice(list.indexOf(go), 1);
            reject(new DOMException("aborted", "AbortError"));
          });
        });
      }
      held.add(name);
      try {
        return await cb({ name });
      } finally {
        release(name);
      }
    },
  } as unknown as LockManager & { held: Set<string> };
}

describe("acquireHubLock", () => {
  it("grants the first caller and refuses a second that times out", async () => {
    const locks = fakeLocks();
    const a = await acquireHubLock("hid1", locks, 20);
    expect(a).not.toBeNull();
    expect(await acquireHubLock("hid1", locks, 20)).toBeNull();
    expect(await acquireHubLock("hid2", locks, 20)).not.toBeNull();
  });

  it("waits for a lock released shortly after (React StrictMode remount)", async () => {
    const locks = fakeLocks();
    const a = await acquireHubLock("hid1", locks, 500);
    const second = acquireHubLock("hid1", locks, 500);
    setTimeout(() => a!.release(), 10);
    expect(await second).not.toBeNull();
  });

  it("grants without a guard when the Web Locks API is missing", async () => {
    expect(await acquireHubLock("hid1", undefined)).not.toBeNull();
  });
});
