// TTS voice comparison on the page (P49): each voice says the app's phrases with the app's style
// line; gemini-3.8-flash transcribes them clean and through a noisy room. Browser only.
import type { AI } from "firebase/ai";
import { TTS_MODEL, TTS_STYLE } from "../../../web/src/voice/tts";
import { recordingCall, transcriptSchema } from "./cloud";
import { withRetry } from "./retry";
import { decodeWav, mixRoom, toWav } from "./mix";
import { PRICES_CHECKED, usageCostUsd } from "./pricing";
import { PHRASES, phrasesPerVoice, pickVoice, voiceJobs, voiceRows, type PhraseResult } from "./voices";
import { wordAccuracy } from "./wer";

export const JUDGE_MODEL = "gemini-3.8-flash";
const JUDGE_PROMPT =
  "Transcribe exactly the words spoken in this audio, in English. Write only the words, no notes. If nothing is said, write an empty string.";

export type VoicesDeps = {
  ai: AI;
  guard: () => void;
  spend: (usd: number) => void;
  log: (m: string) => void;
  save: (rel: string, body: Blob | string) => Promise<void>;
  synth: (text: string, voice: string, style: string) => Promise<{ wav: Uint8Array; usd: number }>;
};

const b64 = (bytes: Uint8Array) => {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};

export async function runVoices(d: VoicesDeps): Promise<string> {
  const call = recordingCall(d.ai, (u, model) => d.spend(usageCostUsd(u, model)));
  const transcribe = async (wav: Uint8Array) => {
    const res = await withRetry(() =>
      call({ model: JUDGE_MODEL, prompt: JUDGE_PROMPT, parts: [{ inlineData: { mimeType: "audio/wav", data: b64(wav) } }], schema: transcriptSchema, timeoutMs: 30_000 }),
      { guard: d.guard },
    );
    const parsed = JSON.parse(res.text) as { text?: unknown };
    return typeof parsed.text === "string" ? parsed.text : "";
  };
  const results: (PhraseResult & { heardNoisy: string })[] = [];
  const samples = new Map<string, Uint8Array>();
  const jobs = voiceJobs(new URLSearchParams(globalThis.location?.search ?? ""));
  let i = 0;
  await Promise.all(
    Array.from({ length: 3 }, async () => {
      while (i < jobs.length) {
        const { voice, phrase } = jobs[i++];
        try {
          d.guard();
          const { wav, usd } = await d.synth(phrase, voice, TTS_STYLE);
          const buf = await decodeWav(wav);
          if (phrase === PHRASES[0]) samples.set(voice, wav);
          const noisyWav = toWav(await mixRoom(buf, "large", -35));
          const [clean, noisy] = await Promise.all([transcribe(wav), transcribe(noisyWav)]);
          results.push({ voice, phrase, clean: wordAccuracy(phrase, clean), noisy: wordAccuracy(phrase, noisy), usd, seconds: buf.duration, heardNoisy: noisy });
          d.log(`voice ${voice}: "${phrase.slice(0, 30)}…" clean ${wordAccuracy(phrase, clean).toFixed(2)} noisy ${wordAccuracy(phrase, noisy).toFixed(2)} $${usd.toFixed(5)}`);
        } catch (e) {
          d.log(`voice ${voice} failed on "${phrase.slice(0, 30)}": ${e instanceof Error ? e.message : e}`);
          if (String(e).includes("calls refused")) return;
        }
      }
    }),
  );
  const rows = voiceRows(results).sort((a, b) => b.clarity - a.clarity);
  const pick = rows.length ? pickVoice(rows) : { voice: "Kore", why: "no results" };
  const report = document.getElementById("report")!;
  report.innerHTML = "";
  for (const [voice, wav] of samples) {
    const p = document.createElement("p");
    p.textContent = `${voice}: `;
    const a = document.createElement("audio");
    a.controls = true;
    a.src = URL.createObjectURL(new Blob([wav.slice()], { type: "audio/wav" }));
    p.append(a);
    report.append(p);
  }
  const L = [
    `# Voice eval: TTS voices, ${new Date().toISOString().slice(0, 10)}`,
    "",
    `Model ${TTS_MODEL}, style "${TTS_STYLE}", ${phrasesPerVoice(jobs)} phrases per voice. Judge ${JUDGE_MODEL} transcribes each phrase clean and through a large room with -35 dB pink noise; clarity = word accuracy on the noisy version. Prices checked ${PRICES_CHECKED}.`,
    "",
    "| voice | noisy clarity | clean clarity | $/phrase | seconds/phrase |",
    "|---|---|---|---|---|",
    ...rows.map((r) => `| ${r.voice} | ${(r.clarity * 100).toFixed(1)} | ${(r.clean * 100).toFixed(1)} | ${r.usdPerPhrase.toFixed(5)} | ${r.seconds.toFixed(2)} |`),
    "",
    `**Pick: ${pick.voice}** (${pick.why}).`,
    "",
    "## Misheard (noisy)",
    "",
    ...results.filter((r) => r.noisy < 1).map((r) => `- ${r.voice}: "${r.phrase}" heard "${r.heardNoisy}"`),
  ];
  return L.join("\n") + "\n";
}
