// Prepares a take for the Remotion edit (P19):
//   npx tsx src/prepare.ts take-02
// - transcodes hub/main/backup .webm to H.264 .mp4 in public/media/, cut so video time 0 = take t0
// - converts the hub's sound to public/media/app.m4a, copies narration, music, b-roll and the logo
// - writes src/edit.generated.json: the shot list (buildTimeline), narration timing and captions
import { execSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Marks } from "../capture/marks";
import { loadScript, type BeatId } from "./script";
import { buildTimeline } from "./timeline";
import { captionChunks, toSrt } from "./captions";
import { decodeVideo } from "../capture/decodeVideo";
import { timeMap } from "../capture/stamp";

const take = process.argv[2] ?? "take-02";
const here = join(__dirname, "..");
const root = join(here, "..");
const raw = join(here, "raw", take);
const media = join(here, "public", "media");
mkdirSync(media, { recursive: true });

const sh = (cmd: string) => execSync(cmd, { stdio: ["ignore", "ignore", "inherit"] });
const dur = (f: string) => Number(execSync(`ffprobe -v error -show_entries format=duration -of csv=p=0 "${f}"`).toString().trim());

const actions = JSON.parse(readFileSync(join(raw, "actions.json"), "utf8")) as Record<string, number>;
for (const role of ["hub", "main", "backup"]) {
  const out = join(media, `${role}.mp4`);
  if (existsSync(out) && process.env.FORCE !== "1") continue;
  sh(`ffmpeg -loglevel error -y -i "${join(raw, `${role}.webm`)}" -an -c:v libx264 -preset veryfast -crf 18 -g 30 -pix_fmt yuv420p -r 30 "${out}"`);
}
if (!existsSync(join(media, "app.m4a")) || process.env.FORCE === "1") sh(`ffmpeg -loglevel error -y -i "${join(raw, "audio.wav")}" -c:a aac -b:a 192k "${join(media, "app.m4a")}"`);

const beats = loadScript();
const vo: Partial<Record<BeatId, number>> = {};
for (const b of beats) {
  const src = join(root, "assets", "generated", "P19", `vo-${b.id}.mp3`);
  copyFileSync(src, join(media, `vo-${b.id}.mp3`));
  vo[b.id] = dur(src);
}
const BROLL = ["broll-house-night-a", "broll-living-lamp-a", "broll-kitchen-hob-a", "broll-door-close-a"];
for (const f of BROLL) copyFileSync(join(root, "assets", "generated", "P51", `${f}.mp4`), join(media, `${f}.mp4`));
for (const f of ["music-tension-a", "music-calm-a", "music-resolve-a"]) copyFileSync(join(root, "assets", "generated", "P51", `${f}.mp3`), join(media, `${f}.mp3`));
copyFileSync(join(root, "web", "public", "favicon.svg"), join(media, "logo.svg"));

// Video time drifts from take time (Playwright's screencast lags under load): map it with the page stamps.
const SIZE: Record<string, [number, number]> = { hub: [1920, 1080], main: [412, 915], backup: [412, 915] };
const t0Ms = actions.t0Epoch - actions.stampBase;
const maps = Object.fromEntries(
  Object.entries(SIZE).map(([role, [w, h]]) => [role, timeMap(decodeVideo(join(raw, `${role}.webm`), w, h), t0Ms)]),
);
const marks = JSON.parse(readFileSync(join(raw, "marks.json"), "utf8")) as Marks;
const shots = buildTimeline(beats, marks, vo).map((s) => {
  if (s.source.kind !== "take") return s;
  const a = s.source.inSec!, b = a + s.durSec;
  const video = Object.fromEntries(Object.entries(maps).map(([role, m]) => [role, { at: m(a), rate: (m(b) - m(a)) / (b - a) }]));
  return { ...s, video };
});
const beatStart: Record<string, number> = {};
for (const s of shots) if (beatStart[s.beat] === undefined) beatStart[s.beat] = s.fromSec;
const captions = beats.flatMap((b) => captionChunks(b.narration, beatStart[b.id] + 0.3, vo[b.id] ?? 0));
const total = shots[shots.length - 1].fromSec + shots[shots.length - 1].durSec;
writeFileSync(join(here, "src", "edit.generated.json"), JSON.stringify({ take, total, shots, beatStart, vo, captions, broll: BROLL }, null, 2));
mkdirSync(join(here, "out"), { recursive: true });
writeFileSync(join(here, "out", "hearthguard-demo.srt"), toSrt(captions));
console.log(`edit: ${shots.length} shots, ${total.toFixed(1)} s`);
