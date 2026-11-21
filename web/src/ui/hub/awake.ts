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
