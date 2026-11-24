// The dev server's POST /save-p72/<name>.png (P72), hardened in P75: a malformed path is a 400,
// not a thrown URIError, and the body is capped.
import { safePngName } from "./boxes";

export const MAX_PNG_BYTES = 5 * 1024 * 1024;

/** The PNG name in a request url ("/<name>.png?…"), or null when it is missing, malformed or unsafe. */
export function parsePngName(url: string | undefined): string | null {
  if (url === undefined) return null;
  let path: string;
  try {
    path = decodeURIComponent(url.split("?")[0]);
  } catch {
    return null;
  }
  return safePngName(path.replace(/^\/+/, ""));
}

/** The whole body, or null as soon as it goes over `max` bytes (the rest is not read). */
export async function readBody(req: AsyncIterable<Buffer>, max: number): Promise<Buffer | null> {
  const parts: Buffer[] = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > max) return null;
    parts.push(c);
  }
  return Buffer.concat(parts);
}
