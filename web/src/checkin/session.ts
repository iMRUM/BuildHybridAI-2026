// One voice check-in after a confirmed fall (P34). SDK-free: the Live API sits behind LivePort.
// Spec: docs/superpowers/specs/2026-11-21-p34-fall-voice-check-in-design.md
import { MAX_CHECKIN_TRANSCRIPT, type CheckinOutcome, type CheckinResult } from "../rules/model";

/** The question the device speaks. */
export const CHECKIN_QUESTION = "Are you OK? Say 'I'm fine' if you don't need help.";
/** Counted from the cue being sent: about 3 s for the spoken question, then 15 s of listening. */
export const LISTEN_MS = 18_000;
/** Hard cap from the start, connect included. */
export const CAP_MS = 28_000;

/** A Live audio session that can report the model's `report_checkin` calls. */
export type LivePort = {
  /** Opens the session, mic and speaker. `onCall` gets each report_checkin's arguments. */
  start(onCall: (args: Record<string, unknown>) => void): Promise<void>;
  /** Sends a text turn (the cue to speak the question). Resolves once it is sent. */
  prompt(text: string): Promise<void>;
  /** Closes the mic, the speaker and the session. Safe to call more than once. */
  stop(): Promise<void>;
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

/** The device's own question coming back through the mic (speakers, no headphones). */
const ECHO = /are you ok|say\W*i'?m fine/i;

/**
 * Anything but a clear "ok" counts as needs-help: a wrong guess must escalate, not stay silent.
 * "ok" also needs a real answer in `heard`: an empty one, or the question echoed, is not an answer.
 */
function toOutcome(o: unknown, heard: string): CheckinOutcome {
  if (o !== "ok") return "needs-help";
  return heard.length === 0 || ECHO.test(heard) ? "needs-help" : "ok";
}

/**
 * Runs one check-in: start, cue the question, then wait for the first report_checkin or
 * the end of the listen window (no-answer). Never rejects; failures are no-answer with a reason.
 */
export function runCheckin(port: LivePort, opts: CheckinOpts = {}): Promise<CheckinResult> {
  const listenMs = opts.listenMs ?? LISTEN_MS;
  const capMs = opts.capMs ?? CAP_MS;
  const setTimer = opts.setTimer ?? ((fn: () => void, ms: number) => setTimeout(fn, ms));
  const clearTimer = opts.clearTimer ?? ((t: Timer) => clearTimeout(t as ReturnType<typeof setTimeout>));

  return new Promise<CheckinResult>((resolve) => {
    let settled = false;
    const timers: Timer[] = [];
    const finish = (r: CheckinResult) => {
      if (settled) return;
      settled = true;
      timers.forEach(clearTimer);
      void port.stop().catch(() => {});
      resolve(r);
    };
    const noAnswer = (reason?: string) =>
      finish(reason ? { outcome: "no-answer", transcript: "", reason } : { outcome: "no-answer", transcript: "" });

    let listening = false;
    timers.push(setTimer(() => noAnswer(listening ? undefined : "cap reached before listening started"), capMs));
    void (async () => {
      try {
        await port.start((args) => {
          const heard = oneLine(args.heard);
          finish({ outcome: toOutcome(args.outcome, heard), transcript: heard });
        });
        if (settled) return;
        await port.prompt("Begin the check-in now.");
        if (settled) return;
        listening = true;
        timers.push(setTimer(() => noAnswer(), listenMs));
      } catch (e) {
        noAnswer(errMsg(e));
      }
    })();
  });
}
