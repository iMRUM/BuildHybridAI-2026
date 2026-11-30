// P132: the submission demo cut. Title, duck (cloud only vs hybrid side by side), cat, waves, end card.
// Media lives in public/media/p132 (gitignored): seg/*.mp4 from p132/extract.sh, vo/*.wav from tts.py.
import { Audio } from "@remotion/media";
import { AbsoluteFill, Img, OffthreadVideo as Video, Sequence, interpolate, staticFile, useCurrentFrame } from "remotion";
import { C, SANS, SERIF } from "./theme";

const FPS = 30;
const s = (sec: number) => Math.round(sec * FPS);
const m = (p: string) => staticFile(`media/p132/${p}`);

// Section lengths in seconds; the narration lines fit inside each.
const T = { title: 11, duck: 58, cat: 28, waves: 30, end: 12 };
const DUCK = [{ k: "a", d: 16 }, { k: "b", d: 14 }, { k: "c", d: 6 }, { k: "d", d: 22 }];
export const P132_FRAMES = s(T.title + T.duck + T.cat + T.waves + T.end);

const Fade: React.FC<{ len: number; children: React.ReactNode }> = ({ len, children }) => {
  const f = useCurrentFrame();
  const o = interpolate(f, [0, 10, s(len) - 10, s(len)], [0, 1, 1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return <AbsoluteFill style={{ opacity: o }}>{children}</AbsoluteFill>;
};

/** Fades its content in over 8 frames: soft cuts instead of jump cuts. */
const In: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const f = useCurrentFrame();
  return <AbsoluteFill style={{ opacity: interpolate(f, [0, 8], [0, 1], { extrapolateRight: "clamp" }) }}>{children}</AbsoluteFill>;
};

const Chip: React.FC<{ children: React.ReactNode; tone?: "accent" | "plain"; style?: React.CSSProperties }> = ({ children, tone = "plain", style }) => (
  <div style={{ fontFamily: SANS, fontWeight: 700, fontSize: 30, lineHeight: 1.25, padding: "12px 24px", borderRadius: 14,
    color: tone === "accent" ? C.bg : C.fg, background: tone === "accent" ? C.flame : "rgba(27,21,16,.9)", border: `2px solid ${C.line}`, ...style }}>
    {children}
  </div>
);

const SectionTitle: React.FC<{ n: string; text: string }> = ({ n, text }) => {
  const f = useCurrentFrame();
  const o = interpolate(f, [0, 8, s(3.2), s(3.8)], [0, 1, 1, 0], { extrapolateRight: "clamp" });
  return (
    <div style={{ position: "absolute", top: 28, left: 0, right: 0, display: "flex", justifyContent: "center", opacity: o }}>
      <Chip tone="accent">{n} · {text}</Chip>
    </div>
  );
};

/** Plays clips back to back, full frame. */
const Clips: React.FC<{ clips: { src: string; d: number; audio?: boolean }[] }> = ({ clips }) => {
  let at = 0;
  return (
    <AbsoluteFill style={{ background: C.bg }}>
      {clips.map((c) => {
        const from = s(at);
        at += c.d;
        return (
          <Sequence key={c.src} from={from} durationInFrames={s(c.d)}>
            <In><Video src={m(`seg/${c.src}.mp4`)} muted={!c.audio} style={{ width: 1920, height: 1080 }} /></In>
          </Sequence>
        );
      })}
    </AbsoluteFill>
  );
};

const Title: React.FC = () => (
  <Fade len={T.title}>
    <AbsoluteFill style={{ background: C.bg, justifyContent: "center", alignItems: "center" }}>
      <Img src={m("logo.svg")} style={{ width: 140, height: 140, marginBottom: 30 }} />
      <div style={{ fontFamily: SERIF, fontWeight: 600, fontSize: 116, color: C.fg }}>Hearthguard</div>
      <div style={{ fontFamily: SANS, fontSize: 42, color: C.muted, marginTop: 20 }}>A private AI camera from the phones you already own</div>
      <div style={{ fontFamily: SANS, fontSize: 32, color: C.accent, marginTop: 44 }}>Tell it in plain English what to watch for</div>
    </AbsoluteFill>
  </Fade>
);

const Panel: React.FC<{ src: string; label: string; sub: string; x: number; tone: "accent" | "plain" }> = ({ src, label, sub, x, tone }) => (
  <div style={{ position: "absolute", left: x, top: 200, width: 930 }}>
    <Chip tone={tone} style={{ textAlign: "center", marginBottom: 10 }}>{label}</Chip>
    <div style={{ fontFamily: SANS, fontSize: 26, color: C.muted, textAlign: "center", marginBottom: 16 }}>{sub}</div>
    <div style={{ width: 930, height: 523, borderRadius: 16, overflow: "hidden", border: `2px solid ${C.line}` }}>
      <Video src={m(src)} muted style={{ width: 930, height: 523 }} />
    </div>
  </div>
);

const Duck: React.FC = () => {
  let at = 0;
  return (
    <AbsoluteFill style={{ background: C.bg }}>
      {DUCK.map(({ k, d }) => {
        const from = s(at);
        at += d;
        return (
          <Sequence key={k} from={from} durationInFrames={s(d)}>
            <In><Panel src={`seg/cloud_${k}.mp4`} x={20} tone="plain" label="Cloud only (no Gemini Nano)" sub="Every check sends a frame to Gemini in the cloud" />
            <Panel src={`seg/hyb_${k}.mp4`} x={970} tone="accent" label="Hybrid (Gemini Nano on this laptop)" sub="Nano checks on-device first · 1 frame to the cloud to confirm" /></In>
          </Sequence>
        );
      })}
      <Sequence durationInFrames={s(16)}>
        <div style={{ position: "absolute", left: 0, right: 0, bottom: 60, display: "flex", justifyContent: "center" }}>
          <Chip>An Android phone joins as a camera · rule: “Yellow rubber duck on a tiled floor”</Chip>
        </div>
      </Sequence>
      <Sequence from={s(36)} durationInFrames={s(22)}>
        <div style={{ position: "absolute", left: 0, right: 0, bottom: 60, display: "flex", justifyContent: "center" }}>
          <Chip tone="accent">Both fire · hybrid: on-device match, then “Cloud confirmed”</Chip>
        </div>
      </Sequence>
      <SectionTitle n="1" text="Use your spare phone as a camera" />
    </AbsoluteFill>
  );
};

const Cat: React.FC = () => (
  <AbsoluteFill>
    <Clips clips={[{ src: "cat_a", d: 6 }, { src: "cat_b", d: 5 }, { src: "cat_c", d: 7 }, { src: "cat_bark", d: 10, audio: true }]} />
    <Sequence from={s(11)}>
      <div style={{ position: "absolute", left: 40, bottom: 50 }}><Chip tone="accent">Decided on this laptop by Gemini Nano · 0 frames left the device</Chip></div>
    </Sequence>
    <Sequence from={s(18)}>
      <div style={{ position: "absolute", right: 40, top: 110 }}><Chip>Bark plays on the device that saw it</Chip></div>
    </Sequence>
    <SectionTitle n="2" text="Cat on the counter · Try the demo, no login" />
  </AbsoluteFill>
);

const Waves: React.FC = () => (
  <AbsoluteFill>
    <Clips clips={[{ src: "waves_a", d: 12 }, { src: "waves_b", d: 10 }, { src: "waves_c", d: 8 }]} />
    <div style={{ position: "absolute", left: 40, bottom: 50 }}><Chip>Same rule, two cameras</Chip></div>
    <Sequence from={s(3)} durationInFrames={s(9)}>
      <div style={{ position: "absolute", right: 40, bottom: 50 }}><Chip tone="accent">Dangerous waves: Nano on-device → Cloud confirmed</Chip></div>
    </Sequence>
    <Sequence from={s(12)}>
      <div style={{ position: "absolute", right: 40, bottom: 50 }}><Chip tone="accent">Calm waves: stays quiet</Chip></div>
    </Sequence>
    <SectionTitle n="3" text="Dangerous vs calm waves" />
  </AbsoluteFill>
);

const End: React.FC = () => (
  <Fade len={T.end}>
    <AbsoluteFill style={{ background: C.bg, justifyContent: "center", alignItems: "center", gap: 26 }}>
      <Img src={m("logo.svg")} style={{ width: 110, height: 110 }} />
      <div style={{ fontFamily: SERIF, fontWeight: 600, fontSize: 88, color: C.fg }}>Try the demo, no login</div>
      <div style={{ fontFamily: SANS, fontWeight: 700, fontSize: 50, color: C.accent }}>hearthguard-2026.web.app</div>
      <div style={{ fontFamily: SANS, fontSize: 34, color: C.muted, marginTop: 20 }}>Built with Firebase AI Logic · Gemini Nano on device, Gemini in the cloud</div>
      <div style={{ fontFamily: SANS, fontSize: 28, color: C.muted }}>Open source, Apache-2.0 · Narration is an AI voice (Gemini TTS)</div>
    </AbsoluteFill>
  </Fade>
);

export const P132: React.FC = () => {
  const starts = { title: 0, duck: T.title, cat: T.title + T.duck, waves: T.title + T.duck + T.cat, end: T.title + T.duck + T.cat + T.waves };
  const vo: [string, number][] = [
    ["vo-intro", 0.5], ["vo-duck1", starts.duck + 0.3], ["vo-duck2", starts.duck + 16.3], ["vo-duck3", starts.duck + 36],
    ["vo-cat", starts.cat + 0.5], ["vo-waves", starts.waves + 0.5], ["vo-end", starts.end + 0.2],
  ];
  return (
    <AbsoluteFill style={{ background: C.bg }}>
      <Sequence durationInFrames={s(T.title)}><Title /></Sequence>
      <Sequence from={s(starts.duck)} durationInFrames={s(T.duck)}><Duck /></Sequence>
      <Sequence from={s(starts.cat)} durationInFrames={s(T.cat)}><Cat /></Sequence>
      <Sequence from={s(starts.waves)} durationInFrames={s(T.waves)}><Waves /></Sequence>
      <Sequence from={s(starts.end)} durationInFrames={s(T.end)}><End /></Sequence>
      {vo.map(([n, at]) => (
        <Sequence key={n} from={s(at)}><Audio src={m(`vo/${n}.wav`)} /></Sequence>
      ))}
      <Audio src={m("music.mp3")} loop volume={(f) => interpolate(f, [0, s(2), P132_FRAMES - s(3), P132_FRAMES], [0, 0.08, 0.08, 0], { extrapolateRight: "clamp" })} />
    </AbsoluteFill>
  );
};
