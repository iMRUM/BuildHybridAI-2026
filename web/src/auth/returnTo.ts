/**
 * Where to go after sign-in. Only same-app paths are honoured (no open redirect):
 * a single leading "/", no backslashes, decodable, and not the sign-in page itself.
 * Anything else falls back to the mode picker.
 */
export function safeReturnTo(next: string | null | undefined): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.includes("\\")) return "/";
  try {
    decodeURIComponent(next);
  } catch {
    return "/";
  }
  const path = next.split(/[?#]/, 1)[0];
  if (path === "/signin" || path.startsWith("/signin/")) return "/";
  return next;
}

/** The sign-in URL that returns to `target` afterwards. */
export function signInPath(target: string): string {
  return target === "/" ? "/signin" : `/signin?next=${encodeURIComponent(target)}`;
}
