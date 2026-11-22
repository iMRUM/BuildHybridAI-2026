// Text assistants (P36): the digest and Ask-your-home run on event text only, so they may use
// the SDK's own hybrid mode, PREFER_ON_DEVICE (spec §10.3). Frames never come here (§5.3).
// The device/cloud label is the SDK's `inferenceSource`, never guessed.
import { getAI, getGenerativeModel, GoogleAIBackend, InferenceMode, type AI, type GenerativeModel, type ObjectSchema } from "firebase/ai";
import { app } from "../../firebase/app";
import { DEFAULT_MODEL, loadCloudConfig } from "../cloud/config";
import { recordCost, type CostKind } from "../cost/ledger";
import { browserKV, CapReachedError, CloudCaps, cloudStop } from "../router/cap";
import { nanoForcedOff } from "../router/deviceModel";
import { textTally, type TextTally } from "./tally";

/** "log" (P56): the app wrote the answer from the event log alone; no model ran. */
export type AnswerSource = "device" | "cloud" | "unknown" | "log";
export type TextUsage = { inputTokens: number; outputTokens: number };
export type TextAnswer = { text: string; source: AnswerSource; latencyMs: number; usage?: TextUsage };
/** JSON mode: a JSON Schema for Nano's response constraint and the same shape for the cloud model. */
/** `kind` (P50): the cost ledger's label. */
/** `forceCloud` (P56): run this one call in the cloud, e.g. to retry an on-device answer the app could not read. */
/** `uncounted` (P56): leave the hybrid tally alone; the caller calls `count` if it uses the answer. */
export type AskOptions = { json?: { device: object; cloud: ObjectSchema }; kind?: CostKind; forceCloud?: boolean; uncounted?: boolean };
export type TextAssistant = { ask(prompt: string, opts?: AskOptions): Promise<TextAnswer>; count?(source: AnswerSource): void };
type Caps = Pick<CloudCaps, "canCall" | "countCall">;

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
  /** P50 daily cloud cap; defaults to this browser's. Eval runs (`mode` set) bypass it. */
  caps?: Caps;
  now?: () => number;
  /** Eval only (P48): force Nano ("device") or the cloud ("cloud"); absent = the app's behaviour. */
  mode?: "device" | "cloud";
  temperature?: number;
}): TextAssistant {
  const { ai, cloudModel, forcedCloud, generate = defaultGenerate, clock = () => performance.now(), tally = textTally, temperature = 0.2 } = deps;
  const caps = deps.caps ?? new CloudCaps(browserKV());
  const now = deps.now ?? Date.now;
  const evalMode = deps.mode;
  return {
    async ask(prompt, opts) {
      const json = opts?.json;
      const forceCloud = opts?.forceCloud === true;
      // At the cap the cloud is off: Nano may still answer; a forced-cloud hub, or a forced cloud
      // retry (P56), cannot.
      const cloudAllowed = evalMode ? true : caps.canCall(now());
      if (!cloudAllowed && (forcedCloud || forceCloud)) throw new CapReachedError(cloudStop(caps, now()) ?? "limit");
      const mode =
        evalMode === "device"
          ? InferenceMode.ONLY_ON_DEVICE
          : evalMode === "cloud"
            ? InferenceMode.ONLY_IN_CLOUD
            : !cloudAllowed
              ? InferenceMode.ONLY_ON_DEVICE
              : forcedCloud
                ? InferenceMode.ONLY_IN_CLOUD
                : InferenceMode.PREFER_ON_DEVICE;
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
      let res: Awaited<ReturnType<Generate>>;
      try {
        res = await generate(model, prompt);
      } catch (err) {
        // At the cap only Nano may answer; without Nano the SDK's error means nothing to the user.
        if (!cloudAllowed) throw new CapReachedError(cloudStop(caps, now()) ?? "limit");
        throw err;
      }
      const answer: TextAnswer = {
        text: res.response.text().trim(),
        source: forceCloud ? "cloud" : deps.mode && !res.response.inferenceSource ? deps.mode : sourceOf(res.response.inferenceSource, forcedCloud),
        latencyMs: Math.round(clock() - t0),
      };
      const usage = usageOf(res.response.usageMetadata);
      if (usage) answer.usage = usage;
      if (!opts?.uncounted) tally.record(answer.source);
      // Every call is a real call: the cap and the cost ledger count it even when the tally waits.
      const onDevice = answer.source === "device";
      if (!onDevice && !evalMode) caps.countCall(now());
      recordCost({
        at: now(),
        kind: opts?.kind ?? "text",
        model: onDevice ? "nano" : cloudModel(),
        where: onDevice ? "device" : "cloud",
        inputTokens: usage?.inputTokens ?? 0,
        outputTokens: usage?.outputTokens ?? 0,
      });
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
