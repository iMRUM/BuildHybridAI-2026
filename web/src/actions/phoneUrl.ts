// Makes a sound URL fetchable from a phone on the LAN.
// The hub sees the Storage emulator at 127.0.0.1:9199, which on a phone means the phone itself.

const EMULATOR_PORT = "9199";
const LOOPBACK = new Set(["127.0.0.1", "localhost"]);

export function toPhoneUrl(url: string, opts: { emulator: boolean; joinOrigin: string }): string {
  const origin = opts.joinOrigin.replace(/\/+$/, "");
  if (url.startsWith("/")) return `${origin}${url}`;
  if (!opts.emulator) return url;
  let u: URL;
  let joinHost: string;
  try {
    u = new URL(url);
    joinHost = new URL(origin).hostname;
  } catch {
    return url;
  }
  if (!LOOPBACK.has(u.hostname) || u.port !== EMULATOR_PORT) return url;
  // Mirrors firebase/app.ts, which reaches the emulator at 127.0.0.1 when served from localhost.
  u.hostname = joinHost === "localhost" ? "127.0.0.1" : joinHost;
  return u.toString();
}
