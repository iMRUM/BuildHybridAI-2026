import { describe, expect, it, vi } from "vitest";
import type { Command } from "../sources/webrtc/commands";
import { pcmToWav } from "../voice/wav";
import { SPEAK_CHUNK_BYTES, toBase64 } from "../voice/protocol";
import type { PlayResult, SoundPlayer } from "./player";
import { speakHandler } from "./nodeHandlers";

function fakePlayer(result: PlayResult = { result: "played", durationMs: 700 }) {
  const playBytes = vi.fn(async (_id: string, _b: Uint8Array) => result);
  return { player: { playBytes } as unknown as SoundPlayer, playBytes };
}
const cmd = (c: Record<string, unknown>): Command => ({ id: "c", ...c }) as Command;
const WAV = pcmToWav(new Uint8Array(SPEAK_CHUNK_BYTES + 100)); // two chunks

async function send(h: ReturnType<typeof speakHandler>, key: string, bytes: Uint8Array) {
  const n = Math.ceil(bytes.length / SPEAK_CHUNK_BYTES);
  const replies = [];
  for (let i = 0; i < n; i++) {
    const data = toBase64(bytes.subarray(i * SPEAK_CHUNK_BYTES, (i + 1) * SPEAK_CHUNK_BYTES));
    replies.push(await h["speak-chunk"](cmd({ type: "speak-chunk", key, i, n, data })));
  }
  return replies;
}

describe("speakHandler (phone)", () => {
  it("asks for audio it does not have", async () => {
    const h = speakHandler(fakePlayer().player);
    expect(await h.speak(cmd({ type: "speak", key: "k1" }))).toEqual({ type: "need-audio" });
  });

  it("plays a phrase after receiving its chunks", async () => {
    const fp = fakePlayer();
    const onPlayed = vi.fn();
    const h = speakHandler(fp.player, onPlayed);
    expect(await send(h, "k1", WAV)).toEqual([{ type: "ok" }, { type: "ok" }]);
    expect(await h.speak(cmd({ type: "speak", key: "k1" }))).toEqual({ type: "played", durationMs: 700 });
    expect(fp.playBytes).toHaveBeenCalledWith("speak:k1", WAV);
    expect(onPlayed).toHaveBeenCalledWith("speech", expect.any(Number));
  });

  it("rejects bytes that are not WAV and does not keep them", async () => {
    const h = speakHandler(fakePlayer().player);
    const replies = await send(h, "k1", new Uint8Array(100));
    expect(replies.at(-1)).toEqual({ type: "error", reason: "not audio" });
    expect(await h.speak(cmd({ type: "speak", key: "k1" }))).toEqual({ type: "need-audio" });
  });

  it("rejects chunk indexes and counts out of range", async () => {
    const h = speakHandler(fakePlayer().player);
    const bad = (c: Record<string, unknown>) => h["speak-chunk"](cmd({ type: "speak-chunk", key: "k", data: "", ...c }));
    expect(await bad({ i: 2, n: 2 })).toMatchObject({ type: "error" });
    expect(await bad({ i: -1, n: 2 })).toMatchObject({ type: "error" });
    expect(await bad({ i: 0, n: 1000 })).toMatchObject({ type: "error" });
    expect(await bad({ i: 0.5, n: 2 })).toMatchObject({ type: "error" });
    expect(await h["speak-chunk"](cmd({ type: "speak-chunk", key: 5, i: 0, n: 1, data: "" }))).toMatchObject({ type: "error" });
  });

  it("keeps at most 20 phrases, dropping the oldest", async () => {
    const h = speakHandler(fakePlayer().player);
    const small = pcmToWav(new Uint8Array(10));
    for (let k = 0; k < 21; k++) await send(h, `k${k}`, small);
    expect(await h.speak(cmd({ type: "speak", key: "k0" }))).toEqual({ type: "need-audio" });
    expect((await h.speak(cmd({ type: "speak", key: "k20" }))).type).toBe("played");
  });

  it("reports a blocked player", async () => {
    const h = speakHandler(fakePlayer({ result: "blocked" }).player);
    await send(h, "k1", WAV);
    expect(await h.speak(cmd({ type: "speak", key: "k1" }))).toEqual({ type: "blocked" });
  });
});
