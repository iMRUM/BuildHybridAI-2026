import type { Handler } from "../sources/webrtc/commands";
import { fromBase64, MAX_CHUNKS, MAX_CLIP_BYTES } from "../voice/protocol";
import { isWav } from "../voice/wav";
import type { SoundPlayer } from "./player";

const MAX_PHRASES = 20;

/**
 * `speak` / `speak-chunk` (P35): the hub's spoken phrases, received as WAV in chunks and kept in
 * memory (last 20) so a repeat needs only the key. Bytes are checked to be WAV before keeping.
 */
export function speakHandler(
  player: Pick<SoundPlayer, "playBytes">,
  onPlayed?: (sound: string, at: number) => void,
): Record<string, Handler> {
  const clips = new Map<string, Uint8Array>(); // insertion order = age
  const partial = new Map<string, { n: number; parts: (Uint8Array | undefined)[] }>();
  const bad = (reason: string) => ({ type: "error", reason });

  return {
    "speak-chunk": (cmd) => {
      const { key, i, n, data } = cmd;
      if (typeof key !== "string" || key.length === 0 || key.length > 128 || typeof data !== "string") return bad("bad chunk");
      if (!Number.isInteger(n) || (n as number) < 1 || (n as number) > MAX_CHUNKS) return bad("bad chunk count");
      if (!Number.isInteger(i) || (i as number) < 0 || (i as number) >= (n as number)) return bad("bad chunk index");
      let p = partial.get(key);
      if (!p || p.n !== n) {
        // Filled, not sparse: `some` skips holes.
        p = { n: n as number, parts: Array.from({ length: n as number }, () => undefined) };
        partial.set(key, p);
      }
      try {
        p.parts[i as number] = fromBase64(data);
      } catch {
        partial.delete(key);
        return bad("bad chunk data");
      }
      if (p.parts.some((x) => x === undefined)) return { type: "ok" };
      partial.delete(key);
      const total = p.parts.reduce((s, x) => s + x!.length, 0);
      if (total > MAX_CLIP_BYTES) return bad("clip too large");
      const bytes = new Uint8Array(total);
      let at = 0;
      for (const x of p.parts) {
        bytes.set(x!, at);
        at += x!.length;
      }
      if (!isWav(bytes)) return bad("not audio");
      clips.delete(key);
      clips.set(key, bytes);
      while (clips.size > MAX_PHRASES) clips.delete(clips.keys().next().value as string);
      return { type: "ok" };
    },
    speak: async (cmd) => {
      const { key } = cmd;
      const bytes = typeof key === "string" ? clips.get(key) : undefined;
      if (!bytes) return { type: "need-audio" };
      try {
        const r = await player.playBytes(`speak:${key}`, bytes);
        if (r.result === "played") {
          onPlayed?.("speech", Date.now());
          return { type: "played", durationMs: r.durationMs };
        }
        return { type: r.result };
      } catch (err) {
        return bad(err instanceof Error ? err.message : String(err));
      }
    },
  };
}

export type SoundUrlPolicy = { origin: string; bucket: string; emulatorOrigin: string | null };

const STORAGE_HOST = "https://firebasestorage.googleapis.com";

// Over the USB dev setup the hub may name the same machine localhost or 127.0.0.1.
const host = (u: URL) => (u.hostname === "localhost" ? "127.0.0.1" : u.hostname);

function sameOrigin(u: URL, o: URL): boolean {
  return u.protocol === o.protocol && host(u) === host(o) && u.port === o.port && !u.username && !u.password;
}

function parse(url: string, base?: string): URL | null {
  try {
    return new URL(url, base);
  } catch {
    return null;
  }
}

function hasDotSegment(path: string): boolean {
  let decoded = path;
  try {
    decoded = decodeURIComponent(path);
  } catch {
    return true;
  }
  return decoded.split("/").includes("..");
}

/** Only the app's own built-in sounds and this project's Storage bucket (or its emulator) may be fetched. */
export function isAllowedSoundUrl(url: string, p: SoundUrlPolicy): boolean {
  if (url.startsWith("/") && (url.startsWith("//") || url.includes("..") || /%2e/i.test(url))) return false;
  const base = parse(p.origin);
  const u = parse(url, p.origin);
  if (!base || !u) return false;
  if (u.protocol !== "http:" && u.protocol !== "https:") return false;
  if (hasDotSegment(u.pathname)) return false;
  if (sameOrigin(u, base) && u.pathname.startsWith("/sounds/")) return true;
  const storagePath = `/v0/b/${p.bucket}/o/`;
  if (!u.pathname.startsWith(storagePath)) return false;
  const gcs = new URL(STORAGE_HOST);
  if (sameOrigin(u, gcs)) return true;
  const emu = p.emulatorOrigin ? parse(p.emulatorOrigin) : null;
  return emu != null && sameOrigin(u, emu);
}

export function playSoundHandler(
  player: SoundPlayer,
  policy: SoundUrlPolicy,
  onPlayed?: (sound: string, at: number) => void,
): Record<string, Handler> {
  return {
    "play-sound": async (cmd) => {
      const { sound, url } = cmd;
      if (typeof sound !== "string" || typeof url !== "string" || !isAllowedSoundUrl(url, policy)) {
        return { type: "error", reason: "url not allowed" };
      }
      try {
        const r = await player.play({ id: sound, url });
        if (r.result === "played") {
          onPlayed?.(sound, Date.now());
          return { type: "played", durationMs: r.durationMs };
        }
        return { type: r.result };
      } catch (err) {
        return { type: "error", reason: err instanceof Error ? err.message : String(err) };
      }
    },
  };
}
