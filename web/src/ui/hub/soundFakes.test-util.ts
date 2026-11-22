import { vi } from "vitest";
import { SoundPlayer, type AudioCtxLike } from "../../actions/player";
import type { SoundsRepo } from "./SoundsPanel";

/** A SoundPlayer over a fake AudioContext; `running` starts it unlocked. */
export function fakePlayer(running = false) {
  const listeners: Array<() => void> = [];
  const ctx = {
    state: running ? "running" : "suspended",
    destination: {},
    resume: vi.fn(async () => {
      ctx.state = "running";
      listeners.forEach((l) => l());
    }),
    decodeAudioData: vi.fn(async () => ({ duration: 1 })),
    createBufferSource: vi.fn(() => ({ buffer: null, loop: false, onended: null, connect: vi.fn(), start: vi.fn(), stop: vi.fn() })),
    addEventListener: vi.fn((_t: string, l: () => void) => listeners.push(l)),
  };
  const player = new SoundPlayer({ ctx: () => ctx as unknown as AudioCtxLike, fetchBytes: async () => new ArrayBuffer(8) });
  // Create the context now so state() reflects `running`.
  if (running) void player.unlock();
  return { player, ctx };
}

export const resolveBuiltin = async (id: string) => ({ id, url: `/sounds/${id}.mp3` });

export function fakeSoundsRepo(): SoundsRepo & { upload: ReturnType<typeof vi.fn>; remove: ReturnType<typeof vi.fn> } {
  return {
    watch: (_hid, cb) => {
      cb([]);
      return () => {};
    },
    upload: vi.fn(async () => "new-id"),
    remove: vi.fn(async () => {}),
  };
}
