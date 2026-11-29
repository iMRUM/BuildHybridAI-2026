import { NANO_VISION_OPTIONS } from "../../inference/nanoOptions";
import type { HubModelStatus } from "./routerPort";

type LanguageModelLike = { availability(o?: unknown): Promise<string> };

/** Read-only Gemini Nano status via Chrome's Prompt API. Never downloads (that is P08's flow). */
export async function probeNano(g: { LanguageModel?: LanguageModelLike } = globalThis as never): Promise<HubModelStatus> {
  try {
    const lm = g.LanguageModel;
    if (!lm || typeof lm.availability !== "function") return { state: "unavailable" };
    const a = await lm.availability(NANO_VISION_OPTIONS);
    if (a === "available") return { state: "available" };
    if (a === "downloading") return { state: "downloading", progress: null };
    if (a === "downloadable") return { state: "downloadable" };
    return { state: "unavailable" };
  } catch {
    return { state: "unavailable" };
  }
}
