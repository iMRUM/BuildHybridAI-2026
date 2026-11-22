import type { SoundDoc } from "../../../actions/soundsRepo";
import type { Action, Modality, Source, SourceSelector, SoundTarget } from "../../../rules/model";

export const TARGET_SHORT: Record<SoundTarget, string> = { detecting: "detecting device", hub: "hub", all: "all devices" };
export const TARGET_LONG: Record<SoundTarget, string> = {
  detecting: "the device that saw it",
  hub: "the hub",
  all: "every device",
};

export const allLabel = (m: Modality) => (m === "visual" ? "All cameras" : "All mics");

export function soundName(id: string, uploads: SoundDoc[]): string {
  return uploads.find((u) => u.id === id)?.name ?? id;
}

/** "All cameras" / "All mics", or the chosen sources by name. */
export function describeSources(sel: SourceSelector, modality: Modality, sources: Source[]): string {
  if (sel === "all") return allLabel(modality);
  return sel.map((id) => sources.find((s) => s.id === id)?.name ?? "removed source").join(", ");
}

/** "push · siren · sound: bark on hub". */
export function describeActions(actions: Action[], uploads: SoundDoc[]): string {
  if (actions.length === 0) return "no actions";
  return actions
    .map((a) =>
      a.type === "sound"
        ? `sound: ${soundName(a.sound, uploads)} on ${TARGET_SHORT[a.on]}`
        : a.type === "speak"
          ? `say “${a.text}” on ${TARGET_SHORT[a.on]}`
          : a.type,
    )
    .join(" · ");
}
