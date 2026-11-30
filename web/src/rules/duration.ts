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

const two = (n: number) => String(n).padStart(2, "0");

/** P106: a countdown clock for a rule chip: "0:05", "1:40", "30:00", "1:05:00". */
export function clockDuration(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h > 0 ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`;
}

/** P112: what a typed amount may look like: "5", "1.5", "5.", ".5"; not "1e3", "0x10" or "+5". */
export const PLAIN_DECIMAL = /^(?:\d+(?:\.\d*)?|\.\d+)$/;

/** Whole seconds for a typed amount, or null when it is blank, not a plain decimal or a fraction of a second. */
export function toSeconds(amount: string, unit: DurationUnit): number | null {
  if (!PLAIN_DECIMAL.test(amount.trim())) return null;
  const n = Number(amount);
  const sec = n * UNIT_SEC[unit];
  const whole = Math.round(sec);
  return Math.abs(sec - whole) < 1e-9 ? whole : null;
}
