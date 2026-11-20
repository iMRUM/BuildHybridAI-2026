import type { Modality, Source, SourceSelector } from "../../../rules/model";
import "./rules.css";
import { allLabel } from "./describe";

/** "All" or specific cameras/mics carrying the rule's modality; ids of removed sources stay visible. */
export function SourcesPicker({
  modality,
  sources,
  value,
  onChange,
}: {
  modality: Modality;
  sources: Source[];
  value: SourceSelector;
  onChange: (v: SourceSelector) => void;
}) {
  const want = modality === "visual" ? "video" : "audio";
  const offered = sources.filter((s) => s.modalities.includes(want));
  const chosen = value === "all" ? [] : value;
  const unknown = chosen.filter((id) => !sources.some((s) => s.id === id));

  const toggle = (id: string) => {
    const next = chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id];
    onChange(next.length === 0 ? "all" : next);
  };

  return (
    <div className="chips" role="group" aria-label={modality === "visual" ? "Cameras" : "Mics"}>
      <label className="chip">
        <input type="checkbox" checked={value === "all"} onChange={() => onChange("all")} />
        {allLabel(modality)}
      </label>
      {offered.map((s) => (
        <label key={s.id} className="chip">
          <input type="checkbox" checked={chosen.includes(s.id)} onChange={() => toggle(s.id)} />
          {s.name} <span className="muted">· {s.room}</span>
        </label>
      ))}
      {unknown.map((id) => (
        <label key={id} className="chip">
          <input type="checkbox" checked onChange={() => toggle(id)} aria-label="removed source" />
          <span className="muted">removed source</span>
        </label>
      ))}
    </div>
  );
}
