/**
 * P54: a phone signs in from the one-time code in the hub's pairing QR (`#signin=<code>`),
 * without Google's sign-in page, which Chrome blocks when it holds another Google account.
 */
import { signInWithCustomToken } from "firebase/auth";
import { httpsCallable } from "firebase/functions";
import { auth, functions } from "../firebase/app";

export const SIGN_IN_CODE_TEXT = {
  "code-invalid": "This sign-in code isn't valid. Show the pairing QR on your hub again.",
  "code-used": "This sign-in code was already used. Show the pairing QR on your hub again.",
  "code-expired": "This sign-in code has expired. Show the pairing QR on your hub again.",
  offline: "No network connection. Check it and scan the QR again.",
  other: "Couldn't sign in with the code. Show the pairing QR on your hub again.",
} as const;
export type SignInCodeErrorKey = keyof typeof SIGN_IN_CODE_TEXT;

type Loc = { pathname: string; search: string; hash: string };

/** The code in a URL fragment, or null. */
export function readSignInCode(hash: string): string | null {
  return new URLSearchParams(hash.replace(/^#/, "")).get("signin") || null;
}

/** The same URL (path, query, fragment) without the `signin` fragment param. */
export function stripSignInCode(loc: Loc): string {
  const frag = new URLSearchParams(loc.hash.replace(/^#/, ""));
  frag.delete("signin");
  const rest = frag.toString();
  return `${loc.pathname}${loc.search}${rest ? `#${rest}` : ""}`;
}

/** The callables put the reason in the message (`code-used`, …). */
export function signInCodeErrorKey(e: unknown): SignInCodeErrorKey {
  const err = e as { code?: unknown; message?: unknown } | null;
  if (err?.code === "functions/unavailable") return "offline";
  const m = err?.message;
  if (m === "code-invalid" || m === "code-used" || m === "code-expired") return m;
  if (m === "bad-request") return "code-invalid";
  if (globalThis.navigator?.onLine === false) return "offline";
  return "other";
}

export type RedeemDeps = {
  hash: string;
  url: Loc;
  redeem: (code: string) => Promise<{ token: string }>;
  signIn: (token: string) => Promise<unknown>;
  replaceUrl: (url: string) => void;
};

/** Redeems a code in the URL, if any. Null on success or no code; otherwise the reason to show. */
export async function redeemFromUrl(d: RedeemDeps): Promise<string | null> {
  const code = readSignInCode(d.hash);
  if (!code) return null;
  // Strip first: a reload must never retry a spent or failing code.
  d.replaceUrl(stripSignInCode(d.url));
  try {
    const { token } = await d.redeem(code);
    await d.signIn(token);
    return null;
  } catch (e) {
    return SIGN_IN_CODE_TEXT[signInCodeErrorKey(e)];
  }
}

/** Callables give up after this long, not the SDK's 70 s, so the page never sits on "Loading…". */
export const CODE_CALL_TIMEOUT_MS = 15_000;

/** Runs `fn` once per page load and shares the result (React StrictMode mounts effects twice). */
export function oncePerPage<T>(fn: () => Promise<T>): () => Promise<T> {
  let p: Promise<T> | null = null;
  return () => (p ??= fn());
}

/** The hub's side: a fresh one-time code for its pairing QR. */
export async function mintSignInCode(): Promise<{ code: string; expiresAt: number }> {
  const call = httpsCallable<void, { code: string; expiresAt: number }>(functions, "createSignInCode", {
    timeout: CODE_CALL_TIMEOUT_MS,
  });
  return (await call()).data;
}

/** The production wiring for this page. */
export function pageRedeemDeps(): RedeemDeps {
  const call = httpsCallable<{ code: string }, { token: string }>(functions, "redeemSignInCode", {
    timeout: CODE_CALL_TIMEOUT_MS,
  });
  return {
    hash: location.hash,
    url: { pathname: location.pathname, search: location.search, hash: location.hash },
    redeem: async (code) => (await call({ code })).data,
    signIn: (token) => signInWithCustomToken(auth, token),
    replaceUrl: (url) => history.replaceState(history.state, "", url),
  };
}
