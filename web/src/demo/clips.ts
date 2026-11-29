// P84: the clips each demo camera can play. The bundled clip (assets/demo/) comes first for the original four;
// the rest are long generated clips listed in demo-clips/manifest.json in the judged project's Storage (public
// read, written only by the generator on the Pi). Shuffle picks another one; the choice survives a reload.
import { DEMO_SOURCES, bundledClipUrl } from "./catalog";

export type DemoClip = { url: string; title: string; sec: number };
type Entry = { file: string; sec: number; title: string };

/** Always the judged project: dev against the emulators still plays the published clips. */
export const DEMO_BUCKET = "hearthguard-2026.firebasestorage.app";
const KEY = (sourceId: string) => `hg.demoClip.${sourceId}`;

let manifest: Record<string, Entry[]> = {};
let loading: Promise<void> | null = null;

export function objectUrl(rel: string): string {
  return `https://firebasestorage.googleapis.com/v0/b/${DEMO_BUCKET}/o/${encodeURIComponent(`demo-clips/${rel}`)}?alt=media`;
}

export function manifestUrl(): string {
  return objectUrl("manifest.json");
}

/** Fetches the manifest once per page. Any failure leaves the bundled clips only. */
export function loadManifest(fetchFn: typeof fetch = fetch): Promise<void> {
  loading ??= (async () => {
    try {
      const r = await fetchFn(manifestUrl(), { cache: "no-store" });
      if (!r.ok) return;
      const m = (await r.json()) as { scenarios?: Record<string, unknown> };
      const out: Record<string, Entry[]> = {};
      for (const [k, v] of Object.entries(m.scenarios ?? {})) {
        if (Array.isArray(v)) out[k] = v.filter((e): e is Entry => !!e && typeof (e as Entry).file === "string");
      }
      manifest = out;
    } catch {
      // bundled clips only
    }
  })();
  return loading;
}

export function clipsFor(sourceId: string): DemoClip[] {
  const src = DEMO_SOURCES.find((s) => s.id === sourceId);
  if (!src) return [];
  const bundled = bundledClipUrl(sourceId);
  const first: DemoClip[] = bundled ? [{ url: bundled, title: src.title, sec: 0 }] : [];
  return [...first, ...(manifest[src.scenario] ?? []).map((e) => ({ url: objectUrl(e.file), title: e.title, sec: e.sec }))];
}

function stored(sourceId: string): string | null {
  try {
    return sessionStorage.getItem(KEY(sourceId));
  } catch {
    return null;
  }
}

export function currentClip(sourceId: string): DemoClip | undefined {
  const all = clipsFor(sourceId);
  const want = stored(sourceId);
  return all.find((c) => c.url === want) ?? all[0];
}

/** Another clip for this camera, never the current one when there are two or more. */
export function shuffle(sourceId: string, rand: () => number = Math.random): DemoClip | undefined {
  const all = clipsFor(sourceId);
  const cur = currentClip(sourceId);
  const others = all.filter((c) => c.url !== cur?.url);
  const next = others.length ? others[Math.floor(rand() * others.length) % others.length] : cur;
  if (next) {
    try {
      sessionStorage.setItem(KEY(sourceId), next.url);
    } catch {
      // private mode: the choice lasts until reload
    }
  }
  return next;
}

/** The URL a demo camera plays now, or undefined (not a demo camera, or no clip published yet). */
export function demoClipUrl(sourceId: string): string | undefined {
  return currentClip(sourceId)?.url;
}

/** Tests only. */
export function resetDemoClips(): void {
  manifest = {};
  loading = null;
}
