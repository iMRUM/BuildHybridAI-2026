// Small visual pieces of the P19 edit: phone frame, captions, cut captions, title and end cards.
import type { Caption } from "@remotion/captions";
import { Video } from "@remotion/media";
import { AbsoluteFill, Img, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { C, SANS, SERIF } from "./theme";

/** Covers the capture's time-stamp strip (bottom-left, 160×8 px at page scale) with the app's background. */
export const StampCover: React.FC<{ scale: number }> = ({ scale }) => (
  <div style={{ position: "absolute", left: 0, bottom: 0, width: 164 * scale, height: 10 * scale, background: "#f6ecd9" }} />
);

/** A plain, unbranded phone: rounded body, the recorded window inside, a label above. */
export const PhoneFrame: React.FC<{ src: string; trimBefore: number; playbackRate: number; label: string; x: number; y: number; scale: number }> = ({ src, trimBefore, playbackRate, label, x, y, scale }) => {
  const w = 412 * scale, h = 915 * scale, pad = 10;
  return (
    <div style={{ position: "absolute", left: x, top: y, width: w + pad * 2 }}>
      <div style={{ fontFamily: SANS, fontWeight: 700, fontSize: 24, color: C.muted, textAlign: "center", marginBottom: 12 }}>{label}</div>
      <div style={{ background: "#0d0a08", borderRadius: 38, padding: pad, boxShadow: "0 18px 50px rgba(0,0,0,.55)", border: `2px solid ${C.line}` }}>
        <div style={{ width: w, height: h, borderRadius: 28, overflow: "hidden", position: "relative" }}>
          <Video src={staticFile(src)} trimBefore={trimBefore} playbackRate={playbackRate} muted style={{ width: w, height: h, objectFit: "cover" }} />
          <StampCover scale={scale} />
        </div>
      </div>
    </div>
  );
};

/** The caption whose time covers the current frame, bottom centre. `offsetMs` is where the parent sequence starts. */
export const Captions: React.FC<{ captions: Caption[]; offsetMs: number }> = ({ captions, offsetMs }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const ms = offsetMs + (frame / fps) * 1000;
  const c = captions.find((x) => ms >= x.startMs && ms < x.endMs);
  if (!c) return null;
  return (
    <AbsoluteFill style={{ justifyContent: "flex-end", alignItems: "center", paddingBottom: 46 }}>
      <div style={{ fontFamily: SANS, fontWeight: 700, fontSize: 40, lineHeight: 1.25, color: "#fff", background: "rgba(14,10,7,.82)", padding: "12px 26px", borderRadius: 14, maxWidth: 1500, textAlign: "center" }}>
        {c.text}
      </div>
    </AbsoluteFill>
  );
};

/** "A minute later, nobody answered": says that waiting was cut. */
export const CutCaption: React.FC<{ text: string }> = ({ text }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const opacity = interpolate(frame, [0, 6, 2.6 * fps, 3 * fps], [0, 1, 1, 0], { extrapolateRight: "clamp" });
  return (
    <div style={{ position: "absolute", top: 36, left: 48, opacity, fontFamily: SANS, fontWeight: 700, fontSize: 30, color: C.bg, background: C.flame, padding: "10px 22px", borderRadius: 999 }}>
      {text}
    </div>
  );
};

export const TitleCard: React.FC = () => {
  const frame = useCurrentFrame();
  const opacity = interpolate(frame, [0, 12, 70, 90], [0, 1, 1, 0], { extrapolateRight: "clamp" });
  return (
    <AbsoluteFill style={{ background: C.bg, justifyContent: "center", alignItems: "center", opacity }}>
      <Img src={staticFile("media/logo.svg")} style={{ width: 120, height: 120, marginBottom: 28 }} />
      <div style={{ fontFamily: SERIF, fontWeight: 600, fontSize: 110, color: C.fg }}>Hearthguard</div>
      <div style={{ fontFamily: SANS, fontSize: 38, color: C.muted, marginTop: 18 }}>A private home monitor, on-device first</div>
    </AbsoluteFill>
  );
};

export const EndCard: React.FC<{ url: string }> = ({ url }) => (
  <AbsoluteFill style={{ background: C.bg, justifyContent: "center", alignItems: "center", gap: 26 }}>
    <Img src={staticFile("media/logo.svg")} style={{ width: 96, height: 96 }} />
    <div style={{ fontFamily: SERIF, fontWeight: 600, fontSize: 84, color: C.fg }}>Try the demo, no login</div>
    <div style={{ fontFamily: SANS, fontWeight: 700, fontSize: 46, color: C.accent }}>{url}</div>
    <div style={{ fontFamily: SANS, fontSize: 32, color: C.muted, marginTop: 20 }}>Built with Firebase AI Logic · Gemini Nano on device, Gemini in the cloud</div>
    <div style={{ fontFamily: SANS, fontSize: 28, color: C.muted }}>Open source, Apache-2.0</div>
  </AbsoluteFill>
);
