import type { Handler } from "../sources/webrtc/commands";
import type { SoundPlayer } from "./player";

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
