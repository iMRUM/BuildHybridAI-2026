import { useEffect, useState } from "react";

export type MintSignInCode = () => Promise<{ code: string; expiresAt: number }>;

/** Mint again this long before a code expires, so a scan never meets an expired code. */
const RENEW_BEFORE_MS = 30_000;
/** Renew at least this often, so a code already used doesn't stay on screen. */
const ROTATE_MS = 120_000;
/** After a failed mint, try again this much later. */
const RETRY_MS = 60_000;

/** The pairing URL carrying a one-time sign-in code in its fragment (P54). */
export function withSignInCode(url: string, code: string | null): string {
  return code ? `${url}#signin=${code}` : url;
}

/**
 * A live sign-in code for the pairing QR while `active`: minted at once, renewed before it
 * expires. Null while minting, after a failure (retried in a minute) or with no minter.
 */
export function useSignInCode(active: boolean, mint: MintSignInCode | null): string | null {
  const [code, setCode] = useState<string | null>(null);

  useEffect(() => {
    if (!active || !mint) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const run = () => {
      mint().then(
        ({ code: c, expiresAt }) => {
          if (!live) return;
          setCode(c);
          timer = setTimeout(run, Math.max(0, Math.min(ROTATE_MS, expiresAt - RENEW_BEFORE_MS - Date.now())));
        },
        () => {
          if (!live) return;
          setCode(null);
          timer = setTimeout(run, RETRY_MS);
        },
      );
    };
    run();
    return () => {
      live = false;
      clearTimeout(timer);
      setCode(null);
    };
  }, [active, mint]);

  return code;
}
