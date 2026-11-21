import type { HubDecision } from "./routerPort";

type SourceRef = { id: string; name: string; room: string };

/**
 * The one tile that "breathes" (brief §5): the source of the newest on-device decision made within
 * `windowMs`, skipping alarming tiles (they ring instead). `recent` is newest-first, as in the snapshot.
 */
export function awakeSourceId(
  recent: readonly HubDecision[] | null,
  sources: readonly SourceRef[],
  alarming: ReadonlySet<string>,
  now: number,
  windowMs = 10_000,
): string | null {
  for (const d of recent ?? []) {
    if (d.where !== "device") continue;
    if (now - d.at > windowMs) return null;
    const id = d.sourceId ?? sources.find((s) => s.name === d.sourceName && s.room === d.room)?.id;
    if (id && !alarming.has(id) && sources.some((s) => s.id === id)) return id;
  }
  return null;
}

export type AwakeHold = { id: string; since: number };

/**
 * Keeps the breathing tile for at least one full breath (`holdMs`, the 6 s `breathe` cycle) so the
 * glow doesn't hop between tiles every check (brief §5: only awake things move, slowly). The held
 * tile is let go at once if it starts alarming or stops being live.
 */
export function holdAwake(
  prev: AwakeHold | null,
  candidate: string | null,
  live: ReadonlySet<string>,
  alarming: ReadonlySet<string>,
  now: number,
  holdMs = 6_000,
): AwakeHold | null {
  const valid = prev !== null && live.has(prev.id) && !alarming.has(prev.id);
  if (valid && (now - prev.since < holdMs || candidate === prev.id)) return prev;
  return candidate === null ? null : { id: candidate, since: now };
}
