import { describe, expect, it, vi } from "vitest";
import type { Command } from "../sources/webrtc/commands";
import type { SoundPlayer } from "./player";
import { isAllowedSoundUrl, playSoundHandler, type SoundUrlPolicy } from "./nodeHandlers";

const BUCKET = "hearthguard-2026.firebasestorage.app";
const policy: SoundUrlPolicy = { origin: "https://app.example", bucket: BUCKET, emulatorOrigin: null };
const STORAGE = `https://firebasestorage.googleapis.com/v0/b/${BUCKET}/o/households%2Fh%2Fsounds%2Fx?alt=media&token=t`;

describe("isAllowedSoundUrl", () => {
  it("accepts built-in and storage urls", () => {
    expect(isAllowedSoundUrl("/sounds/bark.mp3", policy)).toBe(true);
    expect(isAllowedSoundUrl("https://app.example/sounds/bark.mp3", policy)).toBe(true);
    expect(isAllowedSoundUrl(STORAGE, policy)).toBe(true);
  });

  it("rejects other hosts, buckets, schemes and the emulator when off", () => {
    expect(isAllowedSoundUrl("https://evil.example/x.mp3", policy)).toBe(false);
    expect(isAllowedSoundUrl("https://firebasestorage.googleapis.com/v0/b/other-bucket/o/x", policy)).toBe(false);
    expect(isAllowedSoundUrl(`http://127.0.0.1:9199/v0/b/${BUCKET}/o/x`, policy)).toBe(false);
    expect(isAllowedSoundUrl("javascript:alert(1)", policy)).toBe(false);
    expect(isAllowedSoundUrl("not a url", policy)).toBe(false);
  });

  it("is not fooled by lookalike hosts or userinfo", () => {
    expect(isAllowedSoundUrl(`https://firebasestorage.googleapis.com.evil.com/v0/b/${BUCKET}/o/x`, policy)).toBe(false);
    expect(isAllowedSoundUrl(`https://firebasestorage.googleapis.com@evil.com/v0/b/${BUCKET}/o/x`, policy)).toBe(false);
    expect(isAllowedSoundUrl(`http://firebasestorage.googleapis.com/v0/b/${BUCKET}/o/x`, policy)).toBe(false);
  });

  it("rejects path traversal in /sounds", () => {
    expect(isAllowedSoundUrl("/sounds/../secret.mp3", policy)).toBe(false);
    expect(isAllowedSoundUrl("/sounds/%2e%2e/secret.mp3", policy)).toBe(false);
  });

  it("treats localhost and 127.0.0.1 as the same host", () => {
    const p = { origin: "http://localhost:5173", bucket: BUCKET, emulatorOrigin: "http://127.0.0.1:9199" };
    expect(isAllowedSoundUrl(`http://localhost:9199/v0/b/${BUCKET}/o/x?alt=media`, p)).toBe(true);
    expect(isAllowedSoundUrl(`http://127.0.0.1:9199/v0/b/${BUCKET}/o/x?alt=media`, p)).toBe(true);
    expect(isAllowedSoundUrl(`http://localhost:9198/v0/b/${BUCKET}/o/x`, p)).toBe(false);
    expect(isAllowedSoundUrl("http://127.0.0.1:5173/sounds/bark.mp3", p)).toBe(true);
  });
});

const cmd = (url: string): Command => ({ id: "1", type: "play-sound", sound: "bark", url });
const fakePlayer = (play: SoundPlayer["play"]) => ({ play }) as unknown as SoundPlayer;

describe("playSoundHandler", () => {
  it("rejects a disallowed url without playing", async () => {
    const play = vi.fn();
    const h = playSoundHandler(fakePlayer(play), policy);
    expect(await h["play-sound"](cmd("https://evil.example/x.mp3"))).toEqual({ type: "error", reason: "url not allowed" });
    expect(await h["play-sound"]({ id: "1", type: "play-sound", sound: 5, url: "/sounds/a.mp3" })).toEqual({ type: "error", reason: "url not allowed" });
    expect(play).not.toHaveBeenCalled();
  });

  it("replies played with the duration and reports it", async () => {
    const play = vi.fn(async () => ({ result: "played" as const, durationMs: 1200 }));
    const onPlayed = vi.fn();
    const h = playSoundHandler(fakePlayer(play), policy, onPlayed);
    vi.spyOn(Date, "now").mockReturnValue(4242);
    expect(await h["play-sound"](cmd("/sounds/bark.mp3"))).toEqual({ type: "played", durationMs: 1200 });
    expect(play).toHaveBeenCalledWith({ id: "bark", url: "/sounds/bark.mp3" });
    expect(onPlayed).toHaveBeenCalledWith("bark", 4242);
    vi.restoreAllMocks();
  });

  it("passes skipped and blocked through without onPlayed", async () => {
    const onPlayed = vi.fn();
    const skipped = playSoundHandler(fakePlayer(async () => ({ result: "skipped" })), policy, onPlayed);
    expect(await skipped["play-sound"](cmd("/sounds/bark.mp3"))).toEqual({ type: "skipped" });
    const blocked = playSoundHandler(fakePlayer(async () => ({ result: "blocked" })), policy, onPlayed);
    expect(await blocked["play-sound"](cmd("/sounds/bark.mp3"))).toEqual({ type: "blocked" });
    expect(onPlayed).not.toHaveBeenCalled();
  });

  it("replies error with the message when play rejects", async () => {
    const h = playSoundHandler(fakePlayer(async () => { throw new Error("decode failed"); }), policy);
    expect(await h["play-sound"](cmd("/sounds/bark.mp3"))).toEqual({ type: "error", reason: "decode failed" });
  });
});
