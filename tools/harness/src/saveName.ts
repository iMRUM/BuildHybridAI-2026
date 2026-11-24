// File names the dev server's POST /save endpoint accepts (P46): letters, digits, dot, dash,
// underscore, ending in .json, no path parts.
export function safeRunName(name: string): string | null {
  return /^[A-Za-z0-9_-][A-Za-z0-9._-]*\.json$/.test(name) && !name.includes("..") ? name : null;
}

/** P76: the run name from a POST /save url, or null (bad name, or an escape that will not decode). */
export function parseRunName(url: string | undefined): string | null {
  if (url === undefined) return null;
  let path: string;
  try {
    path = decodeURIComponent(url.split("?")[0]);
  } catch {
    return null;
  }
  return safeRunName(path.replace(/^\/+/, ""));
}
