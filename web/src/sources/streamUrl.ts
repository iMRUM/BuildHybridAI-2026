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

export type ProbeDeps = { createVideo?: () => HTMLVideoElement; timeoutMs?: number };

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
