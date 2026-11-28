import type { EventDoc } from "../../rules/model";

// 24-hour HH:MM in the viewer's locale (Intl, P43); h23 keeps "17:50" rather than "5:50 PM" on the dense timeline.
const clock = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/**
 * The hub's one clock for events (critique 2026-11-28): the tile's alarm band, the status strip and
 * the event row all say the same thing. "just now" for a pending write (null) and the last minute;
 * else local HH:MM.
 */
export function atTime(at: number | null, now: number): string {
  if (at === null || now - at < 60_000) return "just now";
  return clock.format(at);
}

/** An event's time in the hub's words (see atTime). */
export function eventTime(e: EventDoc, now: number): string {
  return atTime(e.createdAt ? e.createdAt.toMillis() : null, now);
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
