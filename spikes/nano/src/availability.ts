// Chrome Prompt API (`LanguageModel`) helpers. Typed loosely: it is a browser global.
type LM = {
  availability(opts?: unknown): Promise<string>;
  create(opts?: unknown): Promise<unknown>;
};

const OPTIONS = { expectedInputs: [{ type: "image" }, { type: "text" }] };

function lm(g: object): LM | undefined {
  return (g as { LanguageModel?: LM }).LanguageModel;
}

export async function checkAvailability(g: object = globalThis): Promise<string> {
  const api = lm(g);
  if (!api) return "unavailable: Prompt API missing";
  try {
    return await api.availability(OPTIONS);
  } catch (e) {
    return `error: ${e instanceof Error ? e.message : String(e)}`;
  }
}

export async function downloadModel(onProgress: (pct: number) => void, g: object = globalThis): Promise<void> {
  const api = lm(g);
  if (!api) throw new Error("Prompt API missing");
  await api.create({
    ...OPTIONS,
    monitor(m: EventTarget) {
      m.addEventListener("downloadprogress", (e) => onProgress(Math.round((e as unknown as { loaded: number }).loaded * 100)));
    },
  });
}
