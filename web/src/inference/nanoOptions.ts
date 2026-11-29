// P94: one place for the options every on-device (Gemini Nano) request carries. Chrome warns
// "No output language was specified" when a LanguageModel request has none; the app is English.
import type { LanguageModelCreateOptions, LanguageModelExpected } from "firebase/ai";

function deepFreeze<T>(o: T): T {
  if (o && typeof o === "object") {
    for (const v of Object.values(o)) deepFreeze(v);
    Object.freeze(o);
  }
  return o;
}

const englishText = (): LanguageModelExpected => ({ type: "text", languages: ["en"] });

type NanoOptions = Required<Pick<LanguageModelCreateOptions, "expectedInputs" | "expectedOutputs">>;

/** Frame checks: an image plus a text prompt in, English text (JSON) out. */
export const NANO_VISION_OPTIONS: NanoOptions = deepFreeze({
  expectedInputs: [englishText(), { type: "image" }],
  expectedOutputs: [englishText()],
});

/** Text assistants (digest, Ask, rule writer): English text in and out. */
export const NANO_TEXT_OPTIONS: NanoOptions = deepFreeze({
  expectedInputs: [englishText()],
  expectedOutputs: [englishText()],
});
