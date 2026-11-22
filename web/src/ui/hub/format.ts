import type { EventDoc } from "../../rules/model";

const pad = (n: number) => String(n).padStart(2, "0");

/** "just now" for local pending writes (null createdAt) and the last minute; else local HH:MM. */
export function eventTime(e: EventDoc, now: number): string {
  if (!e.createdAt) return "just now";
  const at = e.createdAt.toMillis();
  if (now - at < 60_000) return "just now";
  const d = new Date(at);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function ago(at: number, now: number): string {
  const s = Math.max(0, Math.round((now - at) / 1000));
  if (s < 60) return `${s} s ago`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  return `${Math.round(m / 60)} h ago`;
}

export function ms(n: number | null): string {
  if (n === null || !Number.isFinite(n)) return "—";
  return n >= 1000 ? `${(n / 1000).toFixed(1)} s` : `${Math.round(n)} ms`;
}
