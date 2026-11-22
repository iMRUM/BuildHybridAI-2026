/**
 * P54: when Chrome holds another Google account, the Google popup stays blank (Chrome shows its
 * own account screen) or closes without signing in. Say what to do instead.
 */
import { useCallback, useState } from "react";

export const POPUP_HINT_MS = 20_000;

/** A popup that closed or was replaced without signing in. */
export function isPopupGiveUp(e: unknown): boolean {
  const code = (e as { code?: unknown } | null)?.code;
  return code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request";
}

/** `watch(signIn())` shows the hint if the popup stalls for 20 s or closes without signing in. */
export function useSignInHint(): { hint: boolean; watch: <T>(p: Promise<T>) => Promise<T> } {
  const [hint, setHint] = useState(false);
  const watch = useCallback(<T,>(p: Promise<T>): Promise<T> => {
    const timer = setTimeout(() => setHint(true), POPUP_HINT_MS);
    return p.then(
      (v) => {
        clearTimeout(timer);
        setHint(false);
        return v;
      },
      (e) => {
        clearTimeout(timer);
        if (isPopupGiveUp(e)) setHint(true);
        throw e;
      },
    );
  }, []);
  return { hint, watch };
}

/** The hint, with a copy button for the page's link. `qr`: also suggest the hub's pairing QR. */
export function SignInHint({ url, qr = true }: { url: string; qr?: boolean }) {
  const [copy, setCopy] = useState<"idle" | "copied" | "failed">("idle");
  // The clipboard needs a secure context.
  const onCopy = () => {
    if (!navigator.clipboard) return setCopy("failed");
    navigator.clipboard.writeText(url).then(
      () => setCopy("copied"),
      () => setCopy("failed"),
    );
  };
  return (
    <div className="banner signin-hint" role="status">
      <p>
        Is this phone's Chrome signed in to another Google account?{" "}
        {qr
          ? "Scan the pairing QR on your hub to sign in, or open this page in an Incognito tab."
          : "Open this page in an Incognito tab."}
      </p>
      <button type="button" onClick={onCopy}>
        {copy === "copied" ? "Copied" : "Copy link"}
      </button>
      {copy === "failed" && <p className="muted small">Copy failed — the link is {url}</p>}
    </div>
  );
}
