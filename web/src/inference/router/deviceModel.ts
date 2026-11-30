// Nano availability and the two frame runners: on-device (ONLY_ON_DEVICE) and the
// consented cloud vision fallback (ONLY_IN_CLOUD), both with the same batched prompt.
// Never PREFER_ON_DEVICE: it would send frames to the cloud without consent.
import { getGenerativeModel, InferenceMode, type AI } from "firebase/ai";
import { recordCost } from "../cost/ledger";
import { withThinkingFallback } from "../cloud/verifier";
import { blobToBase64 } from "./blob";
import { deviceCloudSchema, deviceJsonSchema } from "./devicePrompt";
import { SCENE_JSON_SCHEMA } from "./scenePrompt";
import { NANO_VISION_OPTIONS } from "../nanoOptions";

export type NanoAvailability = "available" | "downloadable" | "downloading" | "unavailable";
/**
 * `boxes` (P72): the cloud-vision runner asks for the box schema; the on-device runner ignores it.
 * `questions` (P101): the prompt's question count; the on-device runner pins Nano's answer count to it.
 */
export type FrameRunner = (args: { prompt: string; jpeg: Blob; timeoutMs: number; boxes?: boolean; questions?: number }) => Promise<{ text: string; tokens: number | null }>;

export const DEVICE_TIMEOUT_MS = 30_000;

const STATES: readonly NanoAvailability[] = ["available", "downloadable", "downloading", "unavailable"];

type LM = { availability(o?: unknown): Promise<string>; create(o?: unknown): Promise<unknown> };
const lm = (g: object) => (g as { LanguageModel?: LM }).LanguageModel;

/** `?nano=off` in the page URL forces "unavailable" (to test the pause and consent flow). */
export function nanoForcedOff(search: string = globalThis.location?.search ?? ""): boolean {
  try {
    return new URLSearchParams(search).get("nano") === "off";
  } catch {
    return false;
  }
}

export async function nanoAvailability(g: object = globalThis): Promise<NanoAvailability> {
  if (nanoForcedOff()) return "unavailable";
  const api = lm(g);
  if (!api) return "unavailable";
  try {
    const s = await api.availability(NANO_VISION_OPTIONS);
    return (STATES as readonly string[]).includes(s) ? (s as NanoAvailability) : "unavailable";
  } catch {
    return "unavailable";
  }
}

export async function downloadNano(onProgress: (pct: number) => void, g: object = globalThis): Promise<void> {
  const api = lm(g);
  if (!api) throw new Error("On-device AI is not supported in this browser");
  await api.create({
    ...NANO_VISION_OPTIONS,
    monitor(m: EventTarget) {
      m.addEventListener("downloadprogress", (e) => onProgress(Math.round((e as unknown as { loaded: number }).loaded * 100)));
    },
  });
}

export class TimeoutError extends Error {
  constructor(ms: number) {
    super(`check timed out after ${ms} ms`);
    this.name = "TimeoutError";
  }
}

export function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const t = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new TimeoutError(ms)), ms);
  });
  return Promise.race([p, t]).finally(() => clearTimeout(timer));
}

export function onDeviceRunner(ai: AI): FrameRunner {
  // The SDK reads responseConstraint from the model, so each answer count gets its own (P101).
  const build = (n?: number) =>
    getGenerativeModel(ai, {
      mode: InferenceMode.ONLY_ON_DEVICE,
      onDeviceParams: {
        createOptions: { ...NANO_VISION_OPTIONS },
        promptOptions: { responseConstraint: deviceJsonSchema(n) },
      },
    });
  const uncounted = build();
  const counted = new Map<number, ReturnType<typeof build>>();
  const modelFor = (n?: number) => {
    if (!n || n < 1) return uncounted;
    let m = counted.get(n);
    if (!m) counted.set(n, (m = build(n)));
    return m;
  };
  return async ({ prompt, jpeg, timeoutMs, questions }) => {
    const model = modelFor(questions);
    const data = await blobToBase64(jpeg);
    const res = await withTimeout(
      model.generateContent([prompt, { type: "inlineData", inlineData: { mimeType: "image/jpeg", data } }]),
      timeoutMs,
    );
    return { text: res.response.text(), tokens: null };
  };
}

/** P85: the rule box's live scene, on-device only (its own model: the JSON constraint is fixed per model). */
export function onDeviceSceneRunner(ai: AI): FrameRunner {
  const model = getGenerativeModel(ai, {
    mode: InferenceMode.ONLY_ON_DEVICE,
    onDeviceParams: {
      createOptions: { ...NANO_VISION_OPTIONS },
      promptOptions: { responseConstraint: SCENE_JSON_SCHEMA },
    },
  });
  return async ({ prompt, jpeg, timeoutMs }) => {
    const data = await blobToBase64(jpeg);
    const res = await withTimeout(
      model.generateContent([prompt, { type: "inlineData", inlineData: { mimeType: "image/jpeg", data } }]),
      timeoutMs,
    );
    return { text: res.response.text(), tokens: null };
  };
}

export function cloudVisionRunner(ai: AI, modelName: () => string): FrameRunner {
  return async ({ prompt, jpeg, timeoutMs, boxes }) => {
    const data = await blobToBase64(jpeg);
    const name = modelName();
    const res = await withThinkingFallback(name, (level) =>
      withTimeout(
        getGenerativeModel(ai, {
          mode: InferenceMode.ONLY_IN_CLOUD,
          inCloudParams: {
            model: name,
            generationConfig: {
              responseMimeType: "application/json",
              responseSchema: deviceCloudSchema({ boxes }),
              temperature: 0,
              ...(level ? { thinkingConfig: { thinkingLevel: level as never } } : {}),
            },
          },
        }).generateContent([prompt, { type: "inlineData", inlineData: { mimeType: "image/jpeg", data } }]),
        timeoutMs,
      ),
    );
    const u = res.response.usageMetadata;
    recordCost({
      at: Date.now(),
      kind: "vision",
      model: name,
      where: "cloud",
      inputTokens: u?.promptTokenCount ?? 0,
      outputTokens: (u?.candidatesTokenCount ?? 0) + (u?.thoughtsTokenCount ?? 0),
    });
    return { text: res.response.text(), tokens: u?.totalTokenCount ?? null };
  };
}
