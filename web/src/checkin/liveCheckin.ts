// The Firebase AI Logic Live API behind LivePort (P34). Cloud only; opened only after a confirmed fall.
import {
  getAI,
  getLiveGenerativeModel,
  GoogleAIBackend,
  ResponseModality,
  Schema,
  startAudioConversation,
  type AudioConversationController,
  type FunctionCall,
  type FunctionResponse,
  type LiveSession,
} from "firebase/ai";
import { app } from "../firebase/app";
import { CHECKIN_QUESTION, type LivePort } from "./session";

export const CHECKIN_MODEL = "gemini-3.1-flash-live-preview";
export const REPORT_FN = "report_checkin";

export const SYSTEM_INSTRUCTION =
  "You are a home safety monitor speaking to someone who may have just fallen. " +
  `When told to begin, say exactly: "${CHECKIN_QUESTION}" Then stop talking and listen. ` +
  `As soon as the person answers, call ${REPORT_FN}. Use outcome "ok" only if they clearly say they are fine ` +
  'or do not need help. Use "needs-help" if they ask for help, sound hurt, in pain, distressed or confused, ' +
  "or their answer is unclear. Put a short quote of what they said in heard. Do not say anything else.";

const reportCheckin = {
  name: REPORT_FN,
  description: "Report the result of the fall check-in once the person has answered.",
  parameters: Schema.object({
    properties: {
      outcome: Schema.enumString({ enum: ["ok", "needs-help"] }),
      heard: Schema.string({ description: "A short quote of what the person said." }),
    },
    optionalProperties: ["heard"],
  }),
};

type NavLike = { userActivation?: { hasBeenActive: boolean } };

/**
 * Chrome keeps an AudioContext suspended until the page has had a user gesture, and the SDK's
 * resume() then never settles: the device would never speak. Fail fast with a reason instead.
 */
export function audioUnlockError(nav: NavLike | undefined): string | null {
  return nav?.userActivation && !nav.userActivation.hasBeenActive
    ? "audio not unlocked (no tap or key press on this page yet)"
    : null;
}

/** A fresh Live session per check-in, with the mic and speaker run by startAudioConversation. */
export function firebaseLivePort(): LivePort {
  let session: LiveSession | null = null;
  let controller: AudioConversationController | null = null;
  let stopped = false;
  return {
    async start(onCall) {
      const locked = audioUnlockError(typeof navigator === "undefined" ? undefined : (navigator as NavLike));
      if (locked) throw new Error(locked);
      const ai = getAI(app, { backend: new GoogleAIBackend(), useLimitedUseAppCheckTokens: true });
      const model = getLiveGenerativeModel(ai, {
        model: CHECKIN_MODEL,
        generationConfig: { responseModalities: [ResponseModality.AUDIO] },
        systemInstruction: SYSTEM_INSTRUCTION,
        tools: [{ functionDeclarations: [reportCheckin] }],
      });
      session = await model.connect();
      if (stopped) return void session.close().catch(() => {});
      const s = session;
      const c = await startAudioConversation(s, {
        functionCallingHandler: async (calls: FunctionCall[]): Promise<FunctionResponse> => {
          const call = calls.find((c) => c.name === REPORT_FN) ?? calls[0];
          if (call?.name === REPORT_FN) onCall((call.args ?? {}) as Record<string, unknown>);
          return { id: call?.id, name: call?.name ?? REPORT_FN, response: { recorded: true } };
        },
      });
      if (stopped) {
        // stop() ran while the mic was opening: close it now rather than listen on a closed check-in.
        await c.stop().catch(() => {});
        await s.close().catch(() => {});
        return;
      }
      controller = c;
    },
    async prompt(text) {
      if (!session) throw new Error("live session not started");
      await session.send(text);
    },
    async stop() {
      stopped = true;
      const c = controller;
      const s = session;
      controller = null;
      session = null;
      await c?.stop().catch(() => {});
      await s?.close().catch(() => {});
    },
  };
}
