// One router per household per browser: a second hub tab would write duplicate events.

/** Long enough for React StrictMode's remount or a just-closed tab to let go. */
export const HUB_LOCK_WAIT_MS = 2_000;

export async function acquireHubLock(
  hid: string,
  locks: LockManager | undefined = globalThis.navigator?.locks,
  waitMs = HUB_LOCK_WAIT_MS,
): Promise<{ release(): void } | null> {
  if (!locks) return { release() {} };
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), waitMs);
  return new Promise((resolve) => {
    locks
      .request(`hearthguard-router-${hid}`, { signal: abort.signal }, () => {
        clearTimeout(timer);
        // Hold the lock until release() resolves this promise.
        return new Promise<void>((done) => resolve({ release: () => done() }));
      })
      .catch(() => {
        clearTimeout(timer);
        resolve(null); // timed out: another tab is the hub
      });
  });
}
