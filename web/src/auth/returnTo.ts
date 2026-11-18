/**
 * Where to go after sign-in. Only same-app paths are honoured (no open redirect):
 * a single leading "/", no backslashes, decodable, and not the sign-in page itself.
 * Anything else falls back to the mode picker.
 */
export function safeReturnTo(next: string | null | undefined): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.includes("\\")) return "/";
  // URL parsing strips tabs and newlines, so "/\t/evil.com" would become "//evil.com".
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001F\u007F]/.test(next)) return "/";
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
