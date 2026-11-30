// P87: "Try the demo" lands here. The judge picks which scenario cameras the demo household gets; only those
// cameras and their rules are seeded (seed.ts), so nothing they did not pick runs hidden. "Change cameras" in
// a demo hub comes back here with the current selection. Design: docs/design/p87-camera-picker.md.
import { useEffect, useRef, useState } from "react";
import { Link, Navigate } from "react-router";
import { useAuth } from "../auth/AuthProvider";
import { db } from "../firebase/app";
import { Loading } from "../ui/shell/states";
import { capLimits } from "../inference/router/cap";
import { saveBinding } from "../sources/bindings";
import { DEFAULT_DEMO_SELECTION, DEMO_GROUPS, DEMO_SOURCES, OWN_CAMERA_ID, type DemoSource } from "./catalog";
import { clipsFor, loadManifest } from "./clips";
import { OwnCameraCard, useOwnCamera, type OwnCameraDeps } from "./OwnCameraCard";
import { applyDemoSelection, currentDemoSelection } from "./seed";
import { demoErrorMessage } from "./useDemo";
import "./demo.css";

export const BUSY_NOTE = "More cameras share the on-device and cloud checks, so each is checked less often.";
const BUSY_ABOVE = 6;
/** P125 critique: why Start waits while the camera prompt is open. */
export const WAITING_NOTE = "Waiting for camera access…";

type Props = OwnCameraDeps & {
  /** Tests: the seeding, the current selection (null: no demo yet), navigation and the manifest fetch. */
  apply?: (ids: string[]) => Promise<void>;
  current?: () => Promise<string[] | null>;
  go?: (path: string) => void;
  fetchFn?: typeof fetch;
};

export function DemoCameraPicker(props: Props) {
  const { user } = useAuth();
  if (!user?.isAnonymous) return <Navigate to="/" replace />;
  return <Picker uid={user.uid} {...props} />;
}

function Picker({
  uid,
  apply = (ids) => applyDemoSelection(db, uid, ids),
  current = () => currentDemoSelection(db, uid),
  go = (path) => window.location.assign(path),
  fetchFn,
  media,
  permissions,
  nano,
}: Props & { uid: string }) {
  /** The clip cameras picked; the guest's own camera is `own` (P125). */
  const [selected, setSelected] = useState<Set<string> | null>(null);
  const [ownStart, setOwnStart] = useState<boolean | null>(null);
  const own = useOwnCamera({ media, permissions, nano }, ownStart);
  const [changing, setChanging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [readFailed, setReadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [, setManifestTick] = useState(0);
  const sending = useRef(false);

  useEffect(() => {
    let live = true;
    setReadFailed(false);
    void current().then(
      (ids) => {
        if (!live) return;
        setChanging(ids !== null);
        setSelected(new Set((ids ?? DEFAULT_DEMO_SELECTION).filter((id) => id !== OWN_CAMERA_ID)));
        setOwnStart(!!ids?.includes(OWN_CAMERA_ID));
      },
      // Never fall back to the default here: one tap on Start would then drop cameras the guest already has.
      () => live && setReadFailed(true),
    );
    void loadManifest(fetchFn).then(() => live && setManifestTick((t) => t + 1));
    return () => {
      live = false;
    };
    // Once per visit, and again on "Try again".
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt]);

  if (readFailed)
    return (
      <section className="demo-picker">
        <p role="alert" className="error">
          Couldn't load your demo cameras. Check the connection and try again.
        </p>
        <button type="button" className="demo-picker-retry" onClick={() => setAttempt((a) => a + 1)}>
          Try again
        </button>
      </section>
    );
  if (!selected) return <Loading label="Loading the demo cameras…" />;

  // P125: the own camera counts only while the device has one (a camera unplugged since drops out on Start).
  const ownOn = own.state === "on" && own.present === true;
  const n = selected.size + (ownOn ? 1 : 0);
  const asking = own.state === "asking";
  const toggle = (id: string) =>
    setSelected((s) => {
      const next = new Set(s);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const start = async () => {
    if (sending.current || n === 0 || asking) return;
    sending.current = true;
    setBusy(true);
    setError(null);
    try {
      // The hub opens the camera from this browser's binding; save it before the seed (P93 can join a running apply).
      const device = own.finish();
      if (ownOn && device) saveBinding(OWN_CAMERA_ID, { videoDeviceId: device });
      await apply([...DEMO_SOURCES.filter((s) => selected.has(s.id)).map((s) => s.id), ...(ownOn ? [OWN_CAMERA_ID] : [])]);
      go("/hub");
    } catch (e) {
      setError(demoErrorMessage(e));
      setBusy(false);
      sending.current = false;
    }
  };
  const label = n === 0 ? "Pick a camera to start" : `${changing ? "Show" : "Start with"} ${n} ${n === 1 ? "camera" : "cameras"}`;

  return (
    <section className="demo-picker">
      <header className="demo-picker-head">
        <h1>{changing ? "Change what the demo watches" : "Pick what the demo watches"}</h1>
        <p className="muted">
          {own.present
            ? "Clip cameras play generated scenes with their rule already set up, and your own camera shows your room live. Pick a few to start; you can change them from the hub."
            : "Each camera plays generated clips with its rule already set up. Pick a few to start; you can change them from the hub."}
        </p>
        {changing && (
          <Link to="/hub" className="demo-picker-back">
            Back to the hub
          </Link>
        )}
      </header>

      {DEMO_GROUPS.map((g) => {
        const cams = DEMO_SOURCES.filter((s) => s.group === g.id);
        const pairs = groupPairs(cams);
        const hid = `demo-group-${g.id}`;
        return (
          <div key={g.id} role="group" aria-labelledby={hid} className={`demo-group demo-group-${g.id}`}>
            <h2 id={hid}>{g.label}</h2>
            {/* P125 critique: pair captions sit under the heading, so every poster in the row starts on one line. */}
            {pairs.filter((p): p is [DemoSource, DemoSource] => Array.isArray(p)).map((pair) => (
              <p key={pair[0].id} className="demo-pair-caption muted small">
                {pair[0].title}: one rule, two scenes. One should alert, one should stay quiet.
              </p>
            ))}
            {g.id === "showcase" && own.onDevice === false && (
              <p className="demo-budget-note muted small">{budgetNote(!!own.present)}</p>
            )}
            <div className="demo-grid">
              {/* P125: the device's own camera leads the showcase, and only exists when there is a camera. */}
              {g.id === "showcase" && own.present && <OwnCameraCard own={own} />}
              {pairs.map((item) =>
                Array.isArray(item) ? (
                  <div key={item[0].id} className="demo-pair">
                    {item.map((s) => (
                      <CameraCard key={s.id} source={s} on={selected.has(s.id)} toggle={toggle} />
                    ))}
                  </div>
                ) : (
                  <CameraCard key={item.id} source={item} on={selected.has(item.id)} toggle={toggle} />
                ),
              )}
            </div>
          </div>
        );
      })}

      <div className="demo-picker-bar">
        <div className="demo-picker-bar-inner">
          <div className="demo-picker-quick">
            <button type="button" className="link" onClick={() => setSelected(new Set(DEMO_SOURCES.map((s) => s.id)))}>
              Select all
            </button>
            <button
              type="button"
              className="link"
              onClick={() => {
                setSelected(new Set());
                own.clear();
              }}
            >
              Clear
            </button>
          </div>
          <p className="demo-picker-note muted small" aria-live="polite">
            {asking ? WAITING_NOTE : n > BUSY_ABOVE ? BUSY_NOTE : ""}
          </p>
          <button type="button" className="primary demo-picker-start" disabled={n === 0 || busy || asking} onClick={start}>
            {busy ? "Setting up the cameras…" : label}
          </button>
        </div>
        {error && (
          <p role="alert" className="error demo-picker-error">
            {error}
          </p>
        )}
      </div>
    </section>
  );
}

/** P125 critique: without Nano the cloud checks the pictures, under the guest's daily budgets; say so up front. */
function budgetNote(ownCamera: boolean): string {
  const { guestClipFrames: clips, guestOwnFrames: mine } = capLimits();
  const budgets = ownCamera ? `${clips} frames a day for the demo clips, ${mine} for your camera` : `${clips} frames a day for the demo clips`;
  return `This browser has no on-device AI, so pictures are checked in the cloud: ${budgets}.`;
}

/** Contrast pairs (a calm card and its partner) sit together, leading their group; singles follow. */
function groupPairs(cams: DemoSource[]): (DemoSource | [DemoSource, DemoSource])[] {
  const pairs: [DemoSource, DemoSource][] = [];
  const paired = new Set<string>();
  for (const calm of cams.filter((c) => c.calm)) {
    const partner = cams.find((c) => !c.calm && c.ruleGroup === calm.ruleGroup);
    if (!partner) continue;
    pairs.push([partner, calm]);
    paired.add(partner.id).add(calm.id);
  }
  return [...pairs, ...cams.filter((c) => !paired.has(c.id))];
}

function CameraCard({ source: s, on, toggle }: { source: DemoSource; on: boolean; toggle(id: string): void }) {
  const first = clipsFor(s.id)[0]?.url;
  const isAudio = s.modalities.includes("audio") && !s.modalities.includes("video");
  const still = typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  return (
    <button type="button" className="demo-card" aria-pressed={on} onClick={() => toggle(s.id)}>
      <span className="demo-card-poster" aria-hidden="true">
        {isAudio ? (
          <SoundArt />
        ) : first ? (
          // Owner, 2026-11-29: the cards play their clips, so a judge sees each scene live before picking.
          // Under reduced motion they hold a still from 1 s in.
          <video src={still ? `${first}#t=1` : first} muted loop autoPlay={!still} playsInline preload={still ? "metadata" : "auto"} tabIndex={-1} />
        ) : (
          <span className="demo-card-pending">Clips still generating</span>
        )}
        <span className="demo-card-check">
          <CheckIcon />
        </span>
      </span>
      <span className="demo-card-title">{s.title}</span>
      <span className="demo-card-rule">{s.ruleText}</span>
      <span className={`demo-card-tag${s.calm ? " calm" : ""}`}>
        {s.tag.split(" · ").map((part, i) => (
          <span key={part} className={tagTone(part)}>
            {i > 0 && <span aria-hidden="true"> · </span>}
            {part}
          </span>
        ))}
      </span>
    </button>
  );
}

/** Teal = decided on this laptop, blue = cloud (brief §1); everything else stays muted. */
function tagTone(part: string): string {
  if (/stay quiet/i.test(part)) return "tone-muted";
  if (/on-device/i.test(part)) return "tone-device";
  if (/cloud/i.test(part)) return "tone-cloud";
  return "tone-muted";
}

const CheckIcon = () => (
  <svg viewBox="0 0 16 16" width={14} height={14} fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" focusable={false}>
    <path d="M3.5 8.5l3 3 6-7" />
  </svg>
);

/** A microphone's view: a quiet waveform drawn in lamplight (no photo for a sound). */
const SoundArt = () => (
  <svg className="demo-card-sound" viewBox="0 0 160 90" preserveAspectRatio="xMidYMid meet" focusable={false}>
    {[6, 14, 26, 18, 34, 22, 40, 28, 16, 30, 20, 10, 24, 12, 6].map((h, i) => (
      <rect key={i} x={12 + i * 9.5} y={45 - h / 2} width={4} height={h} rx={2} />
    ))}
  </svg>
);
