// Small polyfills for older phone browsers that still work as camera nodes (e.g. Chrome 101 on a
// Galaxy A7). Imported first by main.tsx.

/** `AbortSignal.any` (Chrome 116+): Firebase AI Logic 3.x calls it on every request. */
export function abortSignalAny(signals: Iterable<AbortSignal>): AbortSignal {
  const out = new AbortController();
  for (const s of signals) {
    if (s.aborted) {
      out.abort(s.reason);
      break;
    }
    s.addEventListener("abort", () => out.abort(s.reason), { once: true });
  }
  return out.signal;
}

export function installPolyfills(g: typeof globalThis = globalThis): void {
  const AS = g.AbortSignal as { any?: unknown } | undefined;
  if (AS && typeof AS.any !== "function") AS.any = abortSignalAny;
}

installPolyfills();
