import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  session: { send: vi.fn(async () => {}), close: vi.fn(async () => {}) },
  controller: { stop: vi.fn(async () => {}) },
  startAudio: vi.fn(),
}));

vi.mock("firebase/ai", () => ({
  getAI: () => ({}),
  GoogleAIBackend: class {},
  ResponseModality: { AUDIO: "AUDIO" },
  Schema: { object: (o: unknown) => o, enumString: (o: unknown) => o, string: (o: unknown) => o },
  getLiveGenerativeModel: () => ({ connect: async () => h.session }),
  startAudioConversation: h.startAudio,
}));
vi.mock("../firebase/app", () => ({ app: {} }));

import { audioUnlockError, firebaseLivePort } from "./liveCheckin";

beforeEach(() => {
  h.startAudio.mockReset();
  h.controller.stop.mockClear();
  h.session.close.mockClear();
});
afterEach(() => vi.unstubAllGlobals());

describe("firebaseLivePort", () => {
  it("refuses to start when the page has had no user gesture (audio would stay locked)", async () => {
    expect(audioUnlockError({ userActivation: { hasBeenActive: false } })).toMatch(/audio not unlocked/);
    expect(audioUnlockError({ userActivation: { hasBeenActive: true } })).toBeNull();
    expect(audioUnlockError({})).toBeNull(); // browsers without the API: try anyway
    vi.stubGlobal("navigator", { userActivation: { hasBeenActive: false } });
    await expect(firebaseLivePort().start(() => {})).rejects.toThrow(/audio not unlocked/);
    expect(h.startAudio).not.toHaveBeenCalled();
  });

  it("stops the mic at once when stop() came while the audio was starting", async () => {
    vi.stubGlobal("navigator", { userActivation: { hasBeenActive: true } });
    const port = firebaseLivePort();
    let resolveStart!: (c: typeof h.controller) => void;
    h.startAudio.mockImplementation(() => new Promise((r) => (resolveStart = r)));
    const started = port.start(() => {});
    await vi.waitFor(() => expect(h.startAudio).toHaveBeenCalled());
    await port.stop();
    resolveStart(h.controller);
    await started;
    expect(h.controller.stop).toHaveBeenCalledTimes(1);
    expect(h.session.close).toHaveBeenCalled();
  });
});
