// "Test on a camera" (P15): one frame, the router's own one-question prompt, on-device Nano only.
// Nothing is written or uploaded; the frame stays on this laptop.
import { useCallback, useEffect, useRef, useState } from "react";
import { getAI, GoogleAIBackend } from "firebase/ai";
import { app } from "../../../firebase/app";
import { DEVICE_TIMEOUT_MS, onDeviceRunner, type FrameRunner } from "../../../inference/router/deviceModel";
import { buildDevicePrompt, buildQuestions, isDeviceMatch, parseDeviceReply } from "../../../inference/router/devicePrompt";
import type { Rule } from "../../../rules/model";
import type { LiveSource } from "../../../sources/types";
import { startVideoSampler } from "../../../triggers/videoSampler";

export type RuleTestResult =
  | { status: "idle" }
  | { status: "running" }
  | {
      status: "done";
      match: boolean;
      confidence: number;
      note: string;
      latencyMs: number;
      personPresent: boolean;
      imageUrl: string;
    }
  | { status: "error"; message: string };

export type GrabFrame = (source: LiveSource) => Promise<Blob>;

const FIRST_FRAME_MS = 2000;
const NO_PICTURE = "This camera has no picture yet.";

/** One JPEG from a live source: its stream, a one-off sampler, first decodable frame within 2 s. */
export const grabFrame: GrabFrame = async (source) => {
  const stream = await source.start();
  const sampler = startVideoSampler(stream);
  try {
    // The sampler's own <video> decodes frames; wait until it has one before encoding.
    const ready = new Promise<void>((resolve) => sampler.onGrey(() => resolve()));
    const timeout = new Promise<never>((_, reject) => setTimeout(() => reject(new Error(NO_PICTURE)), FIRST_FRAME_MS));
    await Promise.race([ready, timeout]);
    return await sampler.encodeJpeg();
  } finally {
    sampler.stop();
  }
};

let sharedRunner: FrameRunner | null = null;
/** Same AI instance settings as the router (Firebase caches it per app and backend). */
function defaultRunner(): FrameRunner {
  sharedRunner ??= onDeviceRunner(getAI(app, { backend: new GoogleAIBackend(), useLimitedUseAppCheckTokens: true }));
  return sharedRunner;
}

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function useRuleTest({
  runner = defaultRunner,
  grab = grabFrame,
  now = () => performance.now(),
}: { runner?: () => FrameRunner; grab?: GrabFrame; now?: () => number } = {}) {
  const [result, setResult] = useState<RuleTestResult>({ status: "idle" });
  const busy = useRef(false);
  const alive = useRef(true);
  const url = useRef<string | null>(null);

  const dropUrl = () => {
    if (url.current) URL.revokeObjectURL(url.current);
    url.current = null;
  };
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      dropUrl();
    };
  }, []);

  const run = useCallback(
    async (source: LiveSource, detect: string) => {
      if (busy.current) return;
      busy.current = true;
      dropUrl();
      setResult({ status: "running" });
      let out: RuleTestResult;
      try {
        const jpeg = await grab(source);
        const preview = { id: "preview", kind: "custom", detect } as Rule;
        const questions = buildQuestions([preview]);
        const t0 = now();
        let text: string;
        try {
          ({ text } = await runner()({ prompt: buildDevicePrompt(questions), jpeg, timeoutMs: DEVICE_TIMEOUT_MS }));
        } catch (e) {
          throw new Error(`Nano is busy or failed: ${msg(e)}. Try again.`);
        }
        const latencyMs = now() - t0;
        const parsed = parseDeviceReply(text, questions);
        const answer = parsed.ok ? parsed.value.answers.get(1) : undefined;
        if (!parsed.ok || !answer) throw new Error("Nano gave an answer we couldn't read. Try again.");
        url.current = URL.createObjectURL(jpeg);
        out = {
          status: "done",
          match: isDeviceMatch(answer),
          confidence: answer.confidence,
          note: answer.note,
          latencyMs,
          personPresent: parsed.value.personPresent,
          imageUrl: url.current,
        };
      } catch (e) {
        out = { status: "error", message: msg(e) };
      } finally {
        busy.current = false;
      }
      if (alive.current) setResult(out);
      else dropUrl();
    },
    [grab, runner, now],
  );

  const reset = useCallback(() => {
    dropUrl();
    setResult({ status: "idle" });
  }, []);

  return { result, run, reset };
}
