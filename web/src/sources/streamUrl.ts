/** How a pasted stream URL reaches the hub: straight into a <video>, or through the local go2rtc. */
export type StreamRoute = "relay" | "direct-candidate";

const SCHEMES = new Set(["rtsp:", "rtsps:", "rtmp:", "rtmps:", "http:", "https:"]);
const DIRECT_EXT = /\.(m3u8|mp4|webm)$/;

/** Throws when the URL is not one the hub can play or relay. */
export function classifyStreamUrl(raw: string): StreamRoute {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    throw new Error("give an rtsp://, rtmp:// or http(s):// stream URL");
  }
  if (!SCHEMES.has(u.protocol) || !u.host) throw new Error("give an rtsp://, rtmp:// or http(s):// stream URL");
  if (u.protocol !== "http:" && u.protocol !== "https:") return "relay";
  return DIRECT_EXT.test(u.pathname.toLowerCase()) ? "direct-candidate" : "relay";
}

function privateV4(host: string): boolean | null {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!m) return null;
  const [a, b] = [Number(m[1]), Number(m[2])];
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    a >= 224
  );
}

function privateV6(host: string): boolean {
  const h = host.toLowerCase();
  if (h === "::1" || h === "::") return true;
  if (/^f[cd][0-9a-f]{0,2}:/.test(h)) return true; // fc00::/7
  if (/^fe[89ab][0-9a-f]?:/.test(h)) return true; // fe80::/10
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(h);
  return mapped ? privateV4(mapped[1]) === true : false;
}

/**
 * Is this stream on a home network (so the hosted relay cannot reach it)? Private, loopback,
 * link-local and CGNAT addresses, localhost, .local/.lan/.home.arpa names and single-label names.
 * Must match the ranges the relay refuses (tools/go2rtc/hosted.py).
 */
export function isPrivateStreamHost(raw: string): boolean {
  let host: string;
  try {
    host = new URL(raw.trim()).hostname.toLowerCase();
  } catch {
    return false;
  }
  if (host.startsWith("[") && host.endsWith("]")) return privateV6(host.slice(1, -1));
  const v4 = privateV4(host);
  if (v4 !== null) return v4;
  const name = host.replace(/\.$/, "");
  if (!name.includes(".")) return true; // localhost, "nvr" and other single-label names
  return /\.(local|lan|home\.arpa|internal|localhost)$/.test(name);
}

export type ProbeDeps ={ createVideo?: () => HTMLVideoElement; timeoutMs?: number };

function hiddenVideo(): HTMLVideoElement {
  const v = document.createElement("video");
  v.style.display = "none";
  document.body.appendChild(v);
  return v;
}

/**
 * Can Chrome play this URL itself and hand its frames to the hub? Fails on CORS (a tainted
 * element cannot be captured), on codecs, and when nothing plays within the timeout.
 */
export async function probeDirect(url: string, deps: ProbeDeps = {}): Promise<boolean> {
  const v = (deps.createVideo ?? hiddenVideo)();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    v.crossOrigin = "anonymous";
    v.muted = true;
    v.playsInline = true;
    v.src = url.trim();
    const played = v.play().then(
      () => {
        const tracks = (v as HTMLVideoElement & { captureStream(): MediaStream }).captureStream().getVideoTracks();
        tracks.forEach((t) => t.stop());
        return tracks.length > 0;
      },
      () => false,
    );
    const timedOut = new Promise<boolean>((r) => (timer = setTimeout(() => r(false), deps.timeoutMs ?? 6000)));
    return await Promise.race([played, timedOut]);
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
    v.pause();
    v.removeAttribute("src");
    v.load?.();
    v.remove();
  }
}
