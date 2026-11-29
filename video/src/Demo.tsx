// The P19 demo video: real takes of the hosted app, generated narration and music, captions (spec §Edit).
import type { Caption } from "@remotion/captions";
import { Audio, Video } from "@remotion/media";
import { AbsoluteFill, Sequence, interpolate, staticFile, useVideoConfig } from "remotion";
import edit from "./edit.generated.json";
import { Captions, CutCaption, EndCard, PhoneFrame, StampCover, TitleCard } from "./Pieces";
import type { Shot } from "./timeline";
import { C } from "./theme";

type Edit = {
  total: number;
  shots: Shot[];
  beatStart: Record<string, number>;
  vo: Record<string, number>;
  captions: Caption[];
  broll: string[];
};
const E = edit as unknown as Edit;
const SPLIT: Shot["beat"][] = ["fire", "cat", "fall"];
const HUB_SCALE = 0.68;

const talkingAt = (atSec: number) => Object.entries(E.vo).some(([id, d]) => atSec >= E.beatStart[id] + 0.1 && atSec <= E.beatStart[id] + 0.3 + d + 0.4);

/** The app's own sounds (siren, bark, "Are you OK?") are full when nobody narrates, low under the narrator. */
const appVolume = (atSec: number, split: boolean) => (!split ? 0.2 : talkingAt(atSec) ? 0.22 : 0.85);

/** Music is quieter under narration and under the app's own sounds. */
function musicVolume(atSec: number): number {
  const talking = talkingAt(atSec);
  const inTake = E.shots.some((s) => s.source.kind === "take" && SPLIT.includes(s.beat) && atSec >= s.fromSec && atSec < s.fromSec + s.durSec);
  return talking ? 0.07 : inTake ? 0.1 : 0.26;
}

/** Where each window's video starts for this shot, and how fast it plays to stay on the take's clock. */
type VideoAt = Record<"hub" | "main" | "backup", { at: number; rate: number }>;
type TakeShotData = Shot & { video: VideoAt };

const TakeShot: React.FC<{ s: TakeShotData }> = ({ s }) => {
  const { fps } = useVideoConfig();
  const v = s.video;
  const trim = (r: keyof VideoAt) => Math.max(0, Math.round(v[r].at * fps));
  if (!SPLIT.includes(s.beat)) {
    return (
      <AbsoluteFill>
        <Video src={staticFile("media/hub.mp4")} trimBefore={trim("hub")} playbackRate={v.hub.rate} muted style={{ width: 1920, height: 1080 }} />
        <StampCover scale={1} />
      </AbsoluteFill>
    );
  }
  const hw = 1920 * HUB_SCALE, hh = 1080 * HUB_SCALE;
  return (
    <AbsoluteFill style={{ background: C.bg }}>
      <div style={{ position: "absolute", left: 40, top: (1080 - hh) / 2 - 30, width: hw, height: hh, borderRadius: 18, overflow: "hidden", boxShadow: "0 18px 60px rgba(0,0,0,.5)", border: `2px solid ${C.line}` }}>
        <Video src={staticFile("media/hub.mp4")} trimBefore={trim("hub")} playbackRate={v.hub.rate} muted style={{ width: hw, height: hh }} />
        <StampCover scale={HUB_SCALE} />
      </div>
      <div style={{ position: "absolute", left: 40, top: (1080 + hh) / 2 - 18, fontFamily: "'Atkinson Hyperlegible Next', sans-serif", fontWeight: 700, fontSize: 24, color: C.muted }}>
        The hub: this laptop, running Gemini Nano
      </div>
      <PhoneFrame src="media/main.mp4" trimBefore={trim("main")} playbackRate={v.main.rate} label="Main contact" x={1356} y={150} scale={0.58} />
      <PhoneFrame src="media/backup.mp4" trimBefore={trim("backup")} playbackRate={v.backup.rate} label="Backup" x={1636} y={150} scale={0.58} />
    </AbsoluteFill>
  );
};

export const Demo: React.FC = () => {
  const { fps } = useVideoConfig();
  const f = (sec: number) => Math.round(sec * fps);
  const story = E.shots.find((s) => s.beat === "story")!;
  const brollDur = story.durSec / E.broll.length;
  const fireEnd = E.beatStart.cat;
  const hybridStart = E.beatStart.hybrid;
  return (
    <AbsoluteFill style={{ background: C.bg }}>
      {/* Pictures */}
      {E.broll.map((b, i) => (
        <Sequence key={b} name={`Story b-roll ${b}`} from={f(i * brollDur)} durationInFrames={f(brollDur)}>
          <Video src={staticFile(`media/${b}.mp4`)} muted style={{ width: 1920, height: 1080, objectFit: "cover" }} />
        </Sequence>
      ))}
      {E.shots
        .filter((s) => s.source.kind === "take")
        .map((s, i) => (
          <Sequence key={`take-${i}`} name={`${s.beat} take ${i}`} from={f(s.fromSec)} durationInFrames={f(s.durSec)}>
            <TakeShot s={s as TakeShotData} />
            <Audio src={staticFile("media/app.m4a")} trimBefore={f(s.source.inSec ?? 0)} volume={(fr) => appVolume(s.fromSec + fr / fps, SPLIT.includes(s.beat))} />
            {s.cutCaption && <CutCaption text={s.cutCaption} />}
          </Sequence>
        ))}
      <Sequence name="Title" from={f(E.beatStart.intro)} durationInFrames={f(3)}>
        <TitleCard />
      </Sequence>
      <Sequence name="End card" from={f(E.beatStart.end)} durationInFrames={f(E.total - E.beatStart.end)}>
        <EndCard url="hearthguard-2026.web.app" />
      </Sequence>

      {/* Sound */}
      {Object.entries(E.vo).map(([id]) => (
        <Sequence key={`vo-${id}`} name={`Narration ${id}`} from={f(E.beatStart[id] + 0.3)}>
          <Audio src={staticFile(`media/vo-${id}.mp3`)} />
        </Sequence>
      ))}
      <Sequence name="Music tension" from={0} durationInFrames={f(fireEnd)}>
        <Audio src={staticFile("media/music-tension-a.mp3")} loop volume={(fr) => musicVolume(fr / fps) * interpolate(fr, [f(fireEnd) - 45, f(fireEnd)], [1, 0], { extrapolateLeft: "clamp" })} />
      </Sequence>
      <Sequence name="Music calm" from={f(fireEnd)} durationInFrames={f(hybridStart - fireEnd)}>
        <Audio src={staticFile("media/music-calm-a.mp3")} loop volume={(fr) => musicVolume(fireEnd + fr / fps)} />
      </Sequence>
      <Sequence name="Music resolve" from={f(hybridStart)} durationInFrames={f(E.total - hybridStart)}>
        <Audio src={staticFile("media/music-resolve-a.mp3")} loop volume={(fr) => musicVolume(hybridStart + fr / fps)} />
      </Sequence>

      <Captions captions={E.captions} offsetMs={0} />
    </AbsoluteFill>
  );
};

export const DEMO_FRAMES = (fps: number) => Math.round(E.total * fps);
