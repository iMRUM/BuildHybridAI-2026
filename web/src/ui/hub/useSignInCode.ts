import { useEffect, useState } from "react";

export type MintSignInCode = () => Promise<{ code: string; expiresAt: number }>;

/** Mint again this long before a code expires, so a scan never meets an expired code. */
const RENEW_BEFORE_MS = 30_000;
/** Renew at least this often, so a code already used doesn't stay on screen. */
const ROTATE_MS = 120_000;
/** When the hub tab becomes visible with a code this old, mint a fresh one (sleep, throttled timers). */
const STALE_ON_WAKE_MS = 60_000;
/** After a failed mint, retry after this, doubling per failure up to RETRY_MAX_MS. */
const RETRY_MS = 60_000;
const RETRY_MAX_MS = 600_000;

/** The pairing URL carrying a one-time sign-in code in its fragment (P54). */
export function withSignInCode(url: string, code: string | null): string {
  return code ? `${url}#signin=${code}` : url;
}

/**
 * A live sign-in code for the pairing QR while `active`: minted at once, renewed before it
 * expires, at least every two minutes, and when the tab wakes with an old one. `ready` turns
 * true once the first mint settles (at once with no minter), so the QR is never drawn
 * without a code that is on its way. `code` is null after a failure (retried with back-off).
 */
export function useSignInCode(active: boolean, mint: MintSignInCode | null): { code: string | null; ready: boolean } {
  const [code, setCode] = useState<string | null>(null);
  const [ready, setReady] = useState(!mint);

  useEffect(() => {
    if (!active || !mint) {
      setReady(true);
      return;
    }
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let mintedAt = 0;
    let failures = 0;
    let busy = false;
    const schedule = (ms: number) => {
      clearTimeout(timer);
      timer = setTimeout(run, Math.max(0, ms));
    };
    function run() {
      busy = true;
      mint!().then(
        ({ code: c, expiresAt }) => {
          busy = false;
          if (!live) return;
          failures = 0;
          mintedAt = Date.now();
          setCode(c);
          setReady(true);
          schedule(Math.min(ROTATE_MS, expiresAt - RENEW_BEFORE_MS - Date.now()));
        },
        () => {
          busy = false;
          if (!live) return;
          failures += 1;
          setCode(null);
          setReady(true);
          schedule(Math.min(RETRY_MAX_MS, RETRY_MS * 2 ** (failures - 1)));
        },
      );
    }
    const onVisible = () => {
      if (document.visibilityState !== "visible" || busy || failures > 0) return;
      if (Date.now() - mintedAt >= STALE_ON_WAKE_MS) {
        clearTimeout(timer);
        run();
      }
    };
    setReady(false);
    run();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      live = false;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
      setCode(null);
    };
  }, [active, mint]);

  return { code, ready };
}
