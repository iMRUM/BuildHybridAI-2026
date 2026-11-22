// File names the dev server's POST /save endpoint accepts (P46): letters, digits, dot, dash,
// underscore, ending in .json, no path parts.
export function safeRunName(name: string): string | null {
  return /^[A-Za-z0-9_-][A-Za-z0-9._-]*\.json$/.test(name) && !name.includes("..") ? name : null;
}
