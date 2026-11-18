// One router per household per browser: a second hub tab would write duplicate events.

export async function acquireHubLock(
  hid: string,
  locks: LockManager | undefined = globalThis.navigator?.locks,
): Promise<{ release(): void } | null> {
  if (!locks) return { release() {} };
  return new Promise((resolve) => {
    void locks.request(`hearthguard-router-${hid}`, { ifAvailable: true }, (lock) => {
      if (!lock) {
        resolve(null);
        return Promise.resolve();
      }
      // Hold the lock until release() resolves this promise.
      return new Promise<void>((done) => resolve({ release: () => done() }));
    });
  });
}
