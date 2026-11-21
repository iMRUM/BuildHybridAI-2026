import type { HubDecision } from "./routerPort";

type SourceRef = { id: string; name: string; room: string };

/**
 * The one tile that "breathes" (brief §5): the source of the newest on-device decision, if it was
 * made within `windowMs` and that tile is not alarming. `recent` is newest-first, as in the snapshot.
 */
export function awakeSourceId(
  recent: readonly HubDecision[] | null,
  sources: readonly SourceRef[],
  alarming: ReadonlySet<string>,
  now: number,
  windowMs = 10_000,
): string | null {
  const d = recent?.find((x) => x.where === "device");
  if (!d || now - d.at > windowMs) return null;
  const id = d.sourceId ?? sources.find((s) => s.name === d.sourceName && s.room === d.room)?.id;
  return id && !alarming.has(id) && sources.some((s) => s.id === id) ? id : null;
}
