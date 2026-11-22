// Text assistants (P36): the digest and Ask-your-home run on event text only, so they may use
// the SDK's own hybrid mode, PREFER_ON_DEVICE (spec §10.3). Frames never come here (§5.3).
// The device/cloud label is the SDK's `inferenceSource`, never guessed.
import { getAI, getGenerativeModel, GoogleAIBackend, InferenceMode, type AI, type GenerativeModel, type ObjectSchema } from "firebase/ai";
import { app } from "../../firebase/app";
import { DEFAULT_MODEL, loadCloudConfig } from "../cloud/config";
import { nanoForcedOff } from "../router/deviceModel";
import { textTally, type TextTally } from "./tally";

/** "log" (P56): the app wrote the answer from the event log alone; no model ran. */
export type AnswerSource = "device" | "cloud" | "unknown" | "log";
export type TextUsage = { inputTokens: number; outputTokens: number };
export type TextAnswer = { text: string; source: AnswerSource; latencyMs: number; usage?: TextUsage };
/** JSON mode: a JSON Schema for Nano's response constraint and the same shape for the cloud model. */
/** `forceCloud` (P56): run this one call in the cloud, e.g. to retry an on-device answer the app could not read. */
/** `uncounted` (P56): leave the hybrid tally alone; the caller calls `count` if it uses the answer. */
export type AskOptions = { json?: { device: object; cloud: ObjectSchema }; forceCloud?: boolean; uncounted?: boolean };
export type TextAssistant = { ask(prompt: string, opts?: AskOptions): Promise<TextAnswer>; count?(source: AnswerSource): void };

type UsageMetadata = { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number };
type Generate = (
  model: GenerativeModel,
  prompt: string,
) => Promise<{ response: { text(): string; inferenceSource?: string; usageMetadata?: UsageMetadata } }>;

/** Billed tokens; thinking tokens are billed as output. */
export function usageOf(u: UsageMetadata | undefined): TextUsage | undefined {
  if (!u) return undefined;
  return { inputTokens: u.promptTokenCount ?? 0, outputTokens: (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0) };
}

export function sourceOf(inferenceSource: string | undefined, forcedCloud: boolean): AnswerSource {
  if (inferenceSource === "on_device") return "device";
  if (inferenceSource === "in_cloud") return "cloud";
  return forcedCloud ? "cloud" : "unknown";
}

const defaultGenerate: Generate = (model, prompt) => model.generateContent(prompt);

export function createTextAssistant(deps: {
  ai: AI;
  cloudModel: () => string;
  forcedCloud: boolean;
  generate?: Generate;
  clock?: () => number;
  tally?: TextTally;
  /** Eval only (P48): force Nano ("device") or the cloud ("cloud"); absent = the app's behaviour. */
  mode?: "device" | "cloud";
  temperature?: number;
}): TextAssistant {
  const { ai, cloudModel, forcedCloud, generate = defaultGenerate, clock = () => performance.now(), tally = textTally, temperature = 0.2 } = deps;
  const mode =
    deps.mode === "device"
      ? InferenceMode.ONLY_ON_DEVICE
      : deps.mode === "cloud" || forcedCloud
        ? InferenceMode.ONLY_IN_CLOUD
        : InferenceMode.PREFER_ON_DEVICE;
  return {
    async ask(prompt, opts) {
      const json = opts?.json;
      const forceCloud = opts?.forceCloud === true;
      // Built per call: the cloud model name can change once Remote Config loads.
      const model = getGenerativeModel(ai, {
        mode: forceCloud ? InferenceMode.ONLY_IN_CLOUD : mode,
        onDeviceParams: {
          createOptions: { expectedInputs: [{ type: "text" }] },
          ...(json ? { promptOptions: { responseConstraint: json.device } } : {}),
        },
        inCloudParams: {
          model: cloudModel(),
          generationConfig: {
            temperature,
            ...(json ? { responseMimeType: "application/json", responseSchema: json.cloud } : {}),
          },
        },
      });
      const t0 = clock();
      const res = await generate(model, prompt);
      const answer: TextAnswer = {
        text: res.response.text().trim(),
        source: forceCloud ? "cloud" : deps.mode && !res.response.inferenceSource ? deps.mode : sourceOf(res.response.inferenceSource, forcedCloud),
        latencyMs: Math.round(clock() - t0),
      };
      const usage = usageOf(res.response.usageMetadata);
      if (usage) answer.usage = usage;
      if (!opts?.uncounted) tally.record(answer.source);
      return answer;
    },
    count: (source) => tally.record(source),
  };
}

let shared: TextAssistant | undefined;

/** The hub's assistant: App Check-limited tokens, the Remote Config cloud model, `?nano=off` → cloud. */
export function defaultTextAssistant(): TextAssistant {
  if (shared) return shared;
  let modelName = DEFAULT_MODEL;
  void loadCloudConfig(app).then((c) => (modelName = c.modelName));
  shared = createTextAssistant({
    ai: getAI(app, { backend: new GoogleAIBackend(), useLimitedUseAppCheckTokens: true }),
    cloudModel: () => modelName,
    forcedCloud: nanoForcedOff(),
  });
  return shared;
}
