export type CallResult = { ok: true; text: string } | { ok: false; error: unknown };

export function formatResult(r: CallResult): string {
  if (r.ok) return `OK: ${r.text}`;
  const message = r.error instanceof Error ? r.error.message : String(r.error);
  if (/app ?check/i.test(message)) return `APP CHECK FAILED: ${message}`;
  return `ERROR: ${message}`;
}
