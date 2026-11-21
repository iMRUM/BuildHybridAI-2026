// Retries a cloud call on rate limits (the quota project may throttle a burst). Pure.
const RETRYABLE = /429|503|RESOURCE_EXHAUSTED|UNAVAILABLE|overloaded|AppCheck: Fetch/i;

export type RetryOpts = {
  tries?: number;
  /** Runs before every attempt; throwing stops the retries (deadline, cap, Stop). */
  guard?: () => void;
  wait?: (ms: number) => Promise<void>;
};

export async function withRetry<T>(fn: () => Promise<T>, opts: RetryOpts = {}): Promise<T> {
  const tries = opts.tries ?? 4;
  const wait = opts.wait ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  for (let i = 0; ; i++) {
    opts.guard?.();
    try {
      return await fn();
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (i >= tries - 1 || !RETRYABLE.test(msg)) throw e;
      await wait(2000 * 2 ** i);
    }
  }
}
