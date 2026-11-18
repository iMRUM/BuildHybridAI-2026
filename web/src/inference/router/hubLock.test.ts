import { describe, expect, it } from "vitest";
import { acquireHubLock } from "./hubLock";

/** A tiny LockManager: one holder per name, ifAvailable → callback(null) when taken. */
function fakeLocks() {
  const held = new Set<string>();
  return {
    held,
    request(name: string, _opts: { ifAvailable: boolean }, cb: (lock: object | null) => Promise<void>) {
      if (held.has(name)) return cb(null);
      held.add(name);
      return cb({ name }).finally(() => held.delete(name));
    },
  } as unknown as LockManager & { held: Set<string> };
}

describe("acquireHubLock", () => {
  it("grants the first caller and refuses a second until released", async () => {
    const locks = fakeLocks();
    const a = await acquireHubLock("hid1", locks);
    expect(a).not.toBeNull();
    expect(await acquireHubLock("hid1", locks)).toBeNull();
    expect(await acquireHubLock("hid2", locks)).not.toBeNull();
    a!.release();
    await new Promise((r) => setTimeout(r, 0));
    expect(await acquireHubLock("hid1", locks)).not.toBeNull();
  });

  it("grants without a guard when the Web Locks API is missing", async () => {
    expect(await acquireHubLock("hid1", undefined)).not.toBeNull();
  });
});
