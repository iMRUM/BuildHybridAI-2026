// The dev server reads and writes only inside these folders.
import { resolve, sep } from "node:path";

const ALLOWED = ["tools/voiceeval/cases", "tools/voiceeval/results"];

/** The absolute path for `rel` when it is a file path under an allowed folder, else null. */
export function repoPath(repoRoot: string, rel: string): string | null {
  if (rel.startsWith("/") || rel.includes("\0")) return null;
  const abs = resolve(repoRoot, rel);
  return ALLOWED.some((a) => abs.startsWith(resolve(repoRoot, a) + sep)) ? abs : null;
}
