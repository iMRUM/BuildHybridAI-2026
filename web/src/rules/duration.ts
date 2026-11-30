/** P105: cooldowns as people read them. Stored values stay whole seconds. */
export type DurationUnit = "seconds" | "minutes" | "hours";

export const UNIT_SEC: Record<DurationUnit, number> = { seconds: 1, minutes: 60, hours: 3600 };

const LARGEST_FIRST: DurationUnit[] = ["hours", "minutes", "seconds"];

/** The largest unit that divides `sec` exactly; 0 is 0 seconds. */
export function splitDuration(sec: number): { amount: number; unit: DurationUnit } {
  const unit = LARGEST_FIRST.find((u) => sec > 0 && sec % UNIT_SEC[u] === 0) ?? "seconds";
  return { amount: sec / UNIT_SEC[unit], unit };
}

const plural = (n: number, unit: DurationUnit) => `${n} ${n === 1 ? unit.slice(0, -1) : unit}`;

/** "5 minutes", "1 hour 30 minutes", "0 seconds". */
export function durationWords(sec: number): string {
  if (sec <= 0) return plural(0, "seconds");
  const parts: string[] = [];
  let rest = sec;
  for (const u of LARGEST_FIRST) {
    const n = Math.floor(rest / UNIT_SEC[u]);
    if (n > 0) parts.push(plural(n, u));
    rest -= n * UNIT_SEC[u];
  }
  return parts.join(" ");
}

const SHORT: Record<DurationUnit, string> = { hours: "h", minutes: "min", seconds: "s" };

/** P106: compact words for a countdown chip: "45 s", "1 min 40 s", "1 h 5 min", "0 s". */
export function shortDuration(sec: number): string {
  if (sec <= 0) return "0 s";
  const parts: string[] = [];
  let rest = sec;
  for (const u of LARGEST_FIRST) {
    const n = Math.floor(rest / UNIT_SEC[u]);
    if (n > 0) parts.push(`${n} ${SHORT[u]}`);
    rest -= n * UNIT_SEC[u];
  }
  return parts.join(" ");
}

/** Whole seconds for a typed amount, or null when it is blank, not a number, negative or a fraction of a second. */
export function toSeconds(amount: string, unit: DurationUnit): number | null {
  if (amount.trim() === "") return null;
  const n = Number(amount);
  if (!Number.isFinite(n) || n < 0) return null;
  const sec = n * UNIT_SEC[unit];
  const whole = Math.round(sec);
  return Math.abs(sec - whole) < 1e-9 ? whole : null;
}
