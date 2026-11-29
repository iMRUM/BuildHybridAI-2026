// P87: "Try the demo" lands here. The judge picks which scenario cameras the demo household gets; only those
// cameras and their rules are seeded (seed.ts), so nothing they did not pick runs hidden. "Change cameras" in
// a demo hub comes back here with the current selection. Design: docs/design/p87-camera-picker.md.
import { useEffect, useRef, useState } from "react";
import { Link, Navigate } from "react-router";
import { useAuth } from "../auth/AuthProvider";
import { db } from "../firebase/app";
import { Loading } from "../ui/shell/states";
import { DEFAULT_DEMO_SELECTION, DEMO_GROUPS, DEMO_SOURCES, type DemoSource } from "./catalog";
import { clipsFor, loadManifest } from "./clips";
import { applyDemoSelection, currentDemoSelection } from "./seed";
import { demoErrorMessage } from "./useDemo";
import "./demo.css";

export const BUSY_NOTE = "More cameras share the on-device and cloud checks, so each is checked less often.";
const BUSY_ABOVE = 6;

type Props = {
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
}: Props & { uid: string }) {
  const [selected, setSelected] = useState<Set<string> | null>(null);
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
      (ids) => live && (setChanging(ids !== null), setSelected(new Set(ids ?? DEFAULT_DEMO_SELECTION))),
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

  const n = selected.size;
  const toggle = (id: string) =>
    setSelected((s) => {
      const next = new Set(s);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const start = async () => {
    if (sending.current || n === 0) return;
    sending.current = true;
    setBusy(true);
    setError(null);
    try {
      await apply(DEMO_SOURCES.filter((s) => selected.has(s.id)).map((s) => s.id));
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
          Each camera plays generated clips with its rule already set up. Pick a few to start; you can change them from the hub.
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
          <div key={g.id} role="group" aria-labelledby={hid} className="demo-group">
            <h2 id={hid}>{g.label}</h2>
            <div className="demo-grid">
              {pairs.map((item) =>
                Array.isArray(item) ? (
                  <div key={item[0].id} className="demo-pair">
                    <p className="demo-pair-caption muted small">
                      {item[0].title}: one rule, two scenes. One should alert, one should stay quiet.
                    </p>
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
            <button type="button" className="link" onClick={() => setSelected(new Set())}>
              Clear
            </button>
          </div>
          <p className="demo-picker-note muted small" aria-live="polite">
            {n > BUSY_ABOVE ? BUSY_NOTE : ""}
          </p>
          <button type="button" className="primary demo-picker-start" disabled={n === 0 || busy} onClick={start}>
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
