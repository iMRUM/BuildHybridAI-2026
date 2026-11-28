// The demo household's cameras (P14): each plays a bundled, licensed clip from assets/demo/,
// served at /demo/ (see web/vite/demoClips.ts). Ids are fixed so a reload needs no binding.
import type { Source } from "../rules/model";

export type DemoSource = Source & { clip: string };

export const DEMO_SOURCES: readonly DemoSource[] = [
  { id: "demo-living", name: "Living room camera", room: "Living room", kind: "file", modalities: ["video"], clip: "fire-unattended.mp4" },
  { id: "demo-counter", name: "Kitchen camera", room: "Kitchen", kind: "file", modalities: ["video"], clip: "cat-counter-hold.mp4" },
  { id: "demo-hallway", name: "Hallway camera", room: "Hallway", kind: "file", modalities: ["video"], clip: "fall-hold.mp4" },
  { id: "demo-nursery", name: "Nursery mic", room: "Nursery", kind: "file", modalities: ["audio"], clip: "baby-crying.mp3" },
];

/** File names under assets/demo/ that the build serves at /demo/. */
export const DEMO_CLIPS: readonly string[] = DEMO_SOURCES.map((s) => s.clip);

/** The bundled clip URL for a demo camera, or undefined for any other source. */
export function demoClipUrl(sourceId: string): string | undefined {
  const s = DEMO_SOURCES.find((d) => d.id === sourceId);
  return s ? `/demo/${s.clip}` : undefined;
}
