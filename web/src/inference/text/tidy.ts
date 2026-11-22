// Digest and Ask answers as the owner sees them (P48 eval): Nano greets the owner and appends
// what the log covers even when the prompt says not to. Never returns an empty answer.

const GREETING = /^\s*(?:(?:good (?:morning|afternoon|evening|day)|hello|hi|hey)\b[^.!,\n]{0,30}[.!,]|dear [^,\n]{1,30},)\s*/i;
const LOG_COVERS = /[.!?]\s+(?:the|this) log covers\b/i;

export function tidyAnswer(text: string): string {
  const t = text.trim();
  let out = t.replace(GREETING, "");
  // "What the log covers" belongs only in an "I don't know" answer.
  if (!/^I don['’]t know/i.test(out)) {
    const m = LOG_COVERS.exec(out);
    if (m) out = out.slice(0, m.index + 1);
  }
  out = out.trim();
  return out || t;
}
