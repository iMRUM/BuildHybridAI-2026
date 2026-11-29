// The demo household's cameras (P14, P84). The original four each have a bundled, licensed clip from assets/demo/,
// served at /demo/ (see web/vite/demoClips.ts); P84 adds four science/educational/environmental cameras whose
// clips are only the generated ones in Storage (clips.ts). Ids are fixed so a reload needs no binding.
import type { Source } from "../rules/model";

/** `scenario` keys the camera's generated clips in demo-clips/manifest.json (tools/clipgen/p84_prompts.py). */
export type DemoSource = Source & { clip: string | null; scenario: string; title: string };

export const DEMO_SOURCES: readonly DemoSource[] = [
  { id: "demo-living", name: "Living room camera", room: "Living room", kind: "file", modalities: ["video"], clip: "fire-unattended.mp4", scenario: "fire", title: "Unattended fire" },
  { id: "demo-counter", name: "Kitchen camera", room: "Kitchen", kind: "file", modalities: ["video"], clip: "cat-counter-hold.mp4", scenario: "cat", title: "Cat on the counter" },
  { id: "demo-hallway", name: "Hallway camera", room: "Hallway", kind: "file", modalities: ["video"], clip: "fall-hold.mp4", scenario: "fall", title: "Person fallen" },
  { id: "demo-nursery", name: "Nursery mic", room: "Nursery", kind: "file", modalities: ["audio"], clip: "baby-crying.mp3", scenario: "baby", title: "Baby crying" },
  { id: "demo-lab", name: "Science lab camera", room: "Science lab", kind: "file", modalities: ["video"], clip: null, scenario: "lab", title: "Lab bench" },
  { id: "demo-classroom", name: "Classroom camera", room: "Classroom", kind: "file", modalities: ["video"], clip: null, scenario: "classroom", title: "Classroom" },
  { id: "demo-hillside", name: "Hillside camera", room: "Hillside", kind: "file", modalities: ["video"], clip: null, scenario: "hillside", title: "Hillside" },
  { id: "demo-creek", name: "Creek camera", room: "Creek", kind: "file", modalities: ["video"], clip: null, scenario: "creek", title: "Creek" },
];

/** File names under assets/demo/ that the build serves at /demo/. */
export const DEMO_CLIPS: readonly string[] = DEMO_SOURCES.flatMap((s) => (s.clip ? [s.clip] : []));

export function isDemoSource(sourceId: string): boolean {
  return DEMO_SOURCES.some((d) => d.id === sourceId);
}

/** The bundled clip URL for a demo camera, or undefined (another source, or a camera with generated clips only). */
export function bundledClipUrl(sourceId: string): string | undefined {
  const s = DEMO_SOURCES.find((d) => d.id === sourceId);
  return s?.clip ? `/demo/${s.clip}` : undefined;
}
