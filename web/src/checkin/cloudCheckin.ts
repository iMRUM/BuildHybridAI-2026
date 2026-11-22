// The device and cloud side of the voice check-in (P34): the browser speaks and records, and the
// reply goes once to cloud Gemini through Firebase AI Logic (generateContent, which carries App Check).
// Not the Live API: its web WebSocket sends no App Check token (firebase-js-sdk #10018).
import { getAI, GoogleAIBackend, Schema } from "firebase/ai";
import { app } from "../firebase/app";
import { DEFAULT_MODEL, loadCloudConfig } from "../inference/cloud/config";
import { firebaseModelCall, type ModelCall } from "../inference/cloud/verifier";
import { blobToBase64 } from "../inference/router/blob";
import { browserKV, CloudCaps, guardCall } from "../inference/router/cap";
import { CHECKIN_QUESTION, type CheckinIO, type Clip } from "./session";

export const CHECKIN_MODEL = DEFAULT_MODEL;
const CLASSIFY_TIMEOUT_MS = 15_000;
const SPEAK_TIMEOUT_MS = 10_000;

export const CLASSIFY_PROMPT =
  "A home safety monitor has just detected that a person may have fallen. It asked aloud: " +
  `"${CHECKIN_QUESTION}" This audio is the next 10 seconds, recorded in the room.\n` +
  'Answer with outcome "ok" only if a person in the room clearly answers, in English, that they are fine or do not need help. ' +
  'Answer "needs-help" if a person asks for help, sounds hurt, in pain, distressed or confused, answers unclearly, or answers in a language other than English. ' +
  'Answer "no-answer" if no person in the room replies: silence, background noise, only the question itself, or a voice from a TV, radio or other device. ' +
  'A device voice can say "I\'m fine" and is still not a reply: it sounds thin or distant, keeps talking as part of a programme, or does not answer the question. ' +
  'Never guess words in silence or noise. ' +
  'In "heard", write down exactly what the person said, in the language they said it, or "" if nobody replied.';

const replySchema = Schema.object({
  properties: {
    outcome: Schema.enumString({ enum: ["ok", "needs-help", "no-answer"] }),
    heard: Schema.string(),
  },
});

type NavLike = { userActivation?: { hasBeenActive: boolean } };

/** Chrome blocks speech and audio until the page has had a tap or key press: fail fast with a reason. */
export function audioUnlockError(nav: NavLike | undefined): string | null {
  return nav?.userActivation && !nav.userActivation.hasBeenActive
    ? "audio not unlocked (no tap or key press on this page yet)"
    : null;
}

/** One cloud call: what did the person reply? Throws on a failed call or a reply that is not JSON. */
export async function classifyClip(call: ModelCall, clip: Clip, model: string = CHECKIN_MODEL): Promise<Record<string, unknown>> {
  const res = await call({
    model,
    prompt: CLASSIFY_PROMPT,
    // MediaRecorder gives "audio/webm;codecs=opus"; the API's types have no parameters.
    parts: [{ inlineData: { mimeType: clip.mimeType.split(";")[0].trim(), data: clip.data } }],
    schema: replySchema,
    timeoutMs: CLASSIFY_TIMEOUT_MS,
  });
  const parsed: unknown = JSON.parse(res.text);
  if (typeof parsed !== "object" || parsed === null) throw new Error("check-in reply is not an object");
  return parsed as Record<string, unknown>;
}

function speak(text: string): Promise<void> {
  const locked = audioUnlockError(navigator as NavLike);
  if (locked) return Promise.reject(new Error(locked));
  if (typeof speechSynthesis === "undefined") return Promise.reject(new Error("no speech synthesis"));
  return new Promise<void>((resolve, reject) => {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "en-US";
    u.rate = 0.95;
    // Chrome sometimes never fires `end`: go on after a generous wait rather than hang.
    const timer = setTimeout(resolve, SPEAK_TIMEOUT_MS);
    u.onend = () => {
      clearTimeout(timer);
      resolve();
    };
    u.onerror = (e) => {
      clearTimeout(timer);
      reject(new Error(`speech failed: ${e.error}`));
    };
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
  });
}

/**
 * The raw mic, with gain. Recording starts after the question has finished, so there is no echo
 * to cancel, and a person on the floor across the room is faint: Chrome's noise suppression took a
 * reply down to the noise floor in the live test (2026-11-21).
 */
export const RECORD_AUDIO: MediaTrackConstraints = {
  echoCancellation: false,
  noiseSuppression: false,
  autoGainControl: true,
};

async function recordStream(stream: MediaStream, ms: number): Promise<Clip | null> {
  const rec = new MediaRecorder(stream);
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };
  const stopped = new Promise<void>((resolve) => (rec.onstop = () => resolve()));
  rec.start();
  await new Promise((r) => setTimeout(r, ms));
  rec.stop();
  await stopped;
  const blob = new Blob(chunks, { type: rec.mimeType || "audio/webm" });
  if (blob.size === 0) return null;
  return { mimeType: blob.type, data: await blobToBase64(blob) };
}

export type RecordDeps = {
  openRaw: () => Promise<MediaStream>;
  /** The mic track the device is already streaming (a phone node), if any. */
  liveAudio?: () => MediaStreamTrack | null;
  recordStream: (stream: MediaStream, ms: number) => Promise<Clip | null>;
  wrap?: (track: MediaStreamTrack) => MediaStream;
};

/**
 * Records the reply from the raw mic and, at the same time, from a clone of the mic the device is
 * already streaming. Some phones give a second capture only silence while their camera stream holds
 * the mic (Galaxy A7, Chrome 101: MediaRecorder wrote 0 bytes, 2026-11-21); the raw clip wins when
 * it has data. Both run at once because the reply comes only once. The live track itself stays on.
 */
export async function recordReply(ms: number, deps: RecordDeps): Promise<Clip | null> {
  const wrap = deps.wrap ?? ((t: MediaStreamTrack) => new MediaStream([t]));
  const liveTrack = deps.liveAudio?.() ?? null;
  const clone = liveTrack ? liveTrack.clone() : null;
  const capture = async (open: () => Promise<MediaStream>) => {
    const stream = await open();
    try {
      return await deps.recordStream(stream, ms);
    } finally {
      stream.getTracks().forEach((t) => t.stop()); // the mic is closed as soon as the reply is recorded
    }
  };
  const [raw, live] = await Promise.allSettled([
    capture(deps.openRaw),
    clone ? capture(async () => wrap(clone)) : Promise.resolve(null),
  ]);
  if (raw.status === "fulfilled" && raw.value) return raw.value;
  if (live.status === "fulfilled" && live.value) return live.value;
  if (raw.status === "rejected" && !clone) throw raw.reason;
  return null;
}

export type CheckinIOOpts = { liveAudio?: () => MediaStreamTrack | null };

/** The real device and model, on the hub or a phone node. */
export function firebaseCheckinIO(opts: CheckinIOOpts = {}): CheckinIO {
  const call = firebaseModelCall(getAI(app, { backend: new GoogleAIBackend(), useLimitedUseAppCheckTokens: true }), { kind: "checkin" });
  // P50: the daily cloud cap and kill switch apply here too (phone nodes load them themselves).
  void loadCloudConfig(app);
  const caps = new CloudCaps(browserKV());
  const record = (ms: number) =>
    recordReply(ms, {
      openRaw: () => navigator.mediaDevices.getUserMedia({ audio: RECORD_AUDIO }),
      liveAudio: opts.liveAudio,
      recordStream,
    });
  return { speak, record, classify: (clip) => guardCall(caps, Date.now, () => classifyClip(call, clip)) };
}
