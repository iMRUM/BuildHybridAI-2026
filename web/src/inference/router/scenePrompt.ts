// P85: the rule box's live example. One on-device Nano call on a camera's newest frame,
// asking for a short plain description of the scene. Never sent to the cloud.

export const MAX_SCENE_CHARS = 80;

export const SCENE_PROMPT = [
  "You are a home camera. Describe what this camera frame shows in at most 10 words,",
  'as a plain phrase like "A mug on the kitchen counter". Do not guess at things you cannot see.',
  'Answer with JSON only: {"scene": "..."}.',
].join("\n");

export const SCENE_JSON_SCHEMA: object = {
  type: "object",
  properties: { scene: { type: "string" } },
  required: ["scene"],
  additionalProperties: false,
};

/** The scene from Nano's reply, whitespace collapsed and capped; null when there is none. */
export function parseScene(text: string): string | null {
  let v: unknown;
  try {
    v = JSON.parse(text);
  } catch {
    return null;
  }
  const scene = (v as { scene?: unknown } | null)?.scene;
  if (typeof scene !== "string") return null;
  const s = scene.replace(/\s+/g, " ").trim();
  if (!s) return null;
  return s.length <= MAX_SCENE_CHARS ? s : `${s.slice(0, MAX_SCENE_CHARS - 1).trimEnd()}…`;
}
