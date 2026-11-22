// One voice check-in after a confirmed fall (P34): speak, record, classify in the cloud.
// SDK-free: the device and the model sit behind CheckinIO.
// Spec: docs/superpowers/specs/2026-11-21-p34-fall-voice-check-in-design.md (see its amendment:
// the Live API cannot run with App Check on the web, so the reply is recorded and classified).
import { MAX_CHECKIN_TRANSCRIPT, type CheckinOutcome, type CheckinResult } from "../rules/model";

/** The question the device speaks. */
export const CHECKIN_QUESTION = "Are you OK? Say 'I'm fine' if you don't need help.";
/** How long the device records the reply, after the question has been spoken. */
export const LISTEN_MS = 10_000;
/** Hard cap from the start: speaking, recording and the cloud call. */
export const CAP_MS = 35_000;

/** A recorded clip, base64. */
export type Clip = { mimeType: string; data: string };

/** The device's speaker and mic, and the cloud model that hears the reply. */
export type CheckinIO = {
  /** Speaks the text aloud; resolves when it has finished. */
  speak(text: string): Promise<void>;
  /** Records the mic for `ms`; null when nothing was captured. */
  record(ms: number): Promise<Clip | null>;
  /** Asks the cloud model what the reply was: `{ outcome, heard }`, unvalidated. */
  classify(clip: Clip): Promise<Record<string, unknown>>;
};

type Timer = unknown;
export type CheckinOpts = {
  listenMs?: number;
  capMs?: number;
  setTimer?: (fn: () => void, ms: number) => Timer;
  clearTimer?: (t: Timer) => void;
};

const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** One line, at most the stored length. */
export function oneLine(s: unknown): string {
  return typeof s === "string" ? s.replace(/\s+/g, " ").trim().slice(0, MAX_CHECKIN_TRANSCRIPT) : "";
}

/** The device's own question coming back through the mic. */
const ECHO = /are you ok|say\W*i'?m fine/i;

/**
 * Anything unclear counts as needs-help: a wrong guess must escalate, not stay silent.
 * "ok" also needs a real answer in `heard`: an empty one, or the question echoed, is not an answer.
 */
export function toOutcome(o: unknown, heard: string): CheckinOutcome {
  if (o === "no-answer") return "no-answer";
  if (o !== "ok") return "needs-help";
  return heard.length === 0 || ECHO.test(heard) ? "needs-help" : "ok";
}

/** Runs one check-in. Never rejects: failures and the cap are no-answer with a reason. */
export function runCheckin(io: CheckinIO, opts: CheckinOpts = {}): Promise<CheckinResult> {
  const listenMs = opts.listenMs ?? LISTEN_MS;
  const capMs = opts.capMs ?? CAP_MS;
  const setTimer = opts.setTimer ?? ((fn: () => void, ms: number) => setTimeout(fn, ms));
  const clearTimer = opts.clearTimer ?? ((t: Timer) => clearTimeout(t as ReturnType<typeof setTimeout>));

  const noAnswer = (reason?: string): CheckinResult =>
    reason ? { outcome: "no-answer", transcript: "", reason } : { outcome: "no-answer", transcript: "" };

  const run = async (): Promise<CheckinResult> => {
    try {
      await io.speak(CHECKIN_QUESTION);
      const clip = await io.record(listenMs);
      if (!clip || clip.data.length === 0) return noAnswer("nothing recorded");
      const reply = await io.classify(clip);
      const heard = oneLine(reply.heard);
      const outcome = toOutcome(reply.outcome, heard);
      return { outcome, transcript: outcome === "no-answer" ? "" : heard };
    } catch (e) {
      return noAnswer(errMsg(e));
    }
  };

  let timer: Timer;
  const cap = new Promise<CheckinResult>((resolve) => {
    timer = setTimer(() => resolve(noAnswer("cap reached")), capMs);
  });
  return Promise.race([run(), cap]).finally(() => clearTimer(timer));
}
