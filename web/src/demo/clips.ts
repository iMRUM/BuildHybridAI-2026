// P84, P87: the clips each demo camera can play. Its bundled clips (assets/demo/, curated P53 clips) come first;
// the rest are long generated clips listed in demo-clips/manifest.json in the judged project's Storage (public
// read, written only by the generator on the Pi). Shuffle picks another one; the choice survives a reload.
import { DEMO_SOURCES, bundledClipUrls } from "./catalog";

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
    } finally {
      version++;
      for (const cb of [...manifestListeners]) cb();
    }
  })();
  return loading;
}

let version = 0;
const manifestListeners = new Set<() => void>();

/** P102: called once the manifest load settles (listed or failed), so "No clip yet" can change without a redraw. */
export function subscribeManifest(cb: () => void): () => void {
  manifestListeners.add(cb);
  return () => void manifestListeners.delete(cb);
}

/** Goes up each time a manifest load settles; a `useSyncExternalStore` snapshot. */
export function manifestVersion(): number {
  return version;
}

export function clipsFor(sourceId: string): DemoClip[] {
  const src = DEMO_SOURCES.find((s) => s.id === sourceId);
  if (!src) return [];
  const first: DemoClip[] = bundledClipUrls(sourceId).map((url) => ({ url, title: src.title, sec: 0 }));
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

const listeners = new Map<string, Set<(url: string) => void>>();

/** P87: called with the new URL whenever shuffle or advance changes this camera's clip (DemoShuffle restarts it). */
export function onDemoClipChange(sourceId: string, cb: (url: string) => void): () => void {
  const set = listeners.get(sourceId) ?? new Set();
  listeners.set(sourceId, set.add(cb));
  return () => void set.delete(cb);
}

function choose(sourceId: string, next: DemoClip | undefined): DemoClip | undefined {
  if (!next) return next;
  try {
    sessionStorage.setItem(KEY(sourceId), next.url);
  } catch {
    // private mode: the choice lasts until reload
  }
  for (const cb of [...(listeners.get(sourceId) ?? [])]) cb(next.url);
  return next;
}

/** P87: the next clip in order (wrapping around), for a camera whose clip has played long enough. */
export function advance(sourceId: string): DemoClip | undefined {
  const all = clipsFor(sourceId);
  if (all.length < 2) return currentClip(sourceId);
  const i = all.findIndex((c) => c.url === currentClip(sourceId)?.url);
  return choose(sourceId, all[(i + 1) % all.length]);
}

/** Another clip for this camera, never the current one when there are two or more. */
export function shuffle(sourceId: string, rand: () => number = Math.random): DemoClip | undefined {
  const all = clipsFor(sourceId);
  const cur = currentClip(sourceId);
  const others = all.filter((c) => c.url !== cur?.url);
  return choose(sourceId, others.length ? others[Math.floor(rand() * others.length) % others.length] : cur);
}

/** The URL a demo camera plays now, or undefined (not a demo camera, or no clip published yet). */
export function demoClipUrl(sourceId: string): string | undefined {
  return currentClip(sourceId)?.url;
}

/** Tests only. */
export function resetDemoClips(): void {
  manifest = {};
  loading = null;
  listeners.clear();
  version = 0;
  manifestListeners.clear();
}
