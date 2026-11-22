// Labelled clip manifest (tools/harness/clips/manifest.json).
export type FrameSpec = { startSec: number; count: number; spacingMs: number };
export type ClipEntry = {
  id: string;
  /** Relative to the repo root. */
  file: string;
  modality: "visual" | "audio";
  /** Rule id → whether the rule should match this clip. Only listed rules are scored. */
  labels: Record<string, boolean>;
  room: string;
  unattended?: boolean;
  /** Required for video files; images are sent as one frame. */
  frames?: FrameSpec;
  note?: string;
};

const VIDEO = /\.(mp4|webm|mov)$/i;
const IMAGE = /\.(jpe?g|png)$/i;
const AUDIO = /\.(mp3|wav|ogg|webm|m4a|flac)$/i;
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

export function validateManifest(json: unknown, knownRuleIds: string[]): { clips: ClipEntry[]; errors: string[] } {
  if (!isObj(json) || !Array.isArray(json.clips)) return { clips: [], errors: ['manifest must be {"clips": [...]}'] };
  const errors: string[] = [];
  const clips: ClipEntry[] = [];
  const seen = new Set<string>();
  json.clips.forEach((c, i) => {
    const id = isObj(c) && typeof c.id === "string" ? c.id : `#${i}`;
    const err = (m: string) => errors.push(`${id}: ${m}`);
    if (!isObj(c)) return err("not an object");
    const before = errors.length;
    if (typeof c.id !== "string" || !c.id) err("missing id");
    else if (seen.has(c.id)) err("duplicate id");
    else seen.add(c.id);
    if (typeof c.file !== "string" || !c.file) err("missing file");
    if (typeof c.room !== "string" || !c.room) err("missing room");
    if (c.modality !== "visual" && c.modality !== "audio") err("modality must be visual or audio");
    if (!isObj(c.labels) || Object.keys(c.labels).length === 0) err("labels must list at least one rule");
    else
      for (const [k, v] of Object.entries(c.labels)) {
        if (!knownRuleIds.includes(k)) err(`unknown rule "${k}" in labels`);
        if (typeof v !== "boolean") err(`label "${k}" must be true or false`);
      }
    const file = typeof c.file === "string" ? c.file : "";
    if (c.modality === "audio") {
      if (c.frames !== undefined) err("audio clips take no frames");
      if (file && !AUDIO.test(file)) err("audio file type not supported");
    }
    if (c.modality === "visual") {
      if (VIDEO.test(file)) {
        const f = c.frames;
        if (!isObj(f)) err("video clips need frames {startSec, count, spacingMs}");
        else if (!Number.isInteger(f.count) || (f.count as number) < 1 || (f.count as number) > 5) err("frames.count must be 1–5");
        else if (typeof f.startSec !== "number" || typeof f.spacingMs !== "number" || f.startSec < 0 || f.spacingMs <= 0)
          err("frames.startSec must be ≥ 0 and spacingMs > 0");
      } else if (file && !IMAGE.test(file)) err("visual file must be a video or a JPEG/PNG image");
    }
    if (c.unattended !== undefined && typeof c.unattended !== "boolean") err("unattended must be true or false");
    if (errors.length === before) clips.push(c as unknown as ClipEntry);
  });
  return { clips, errors };
}
