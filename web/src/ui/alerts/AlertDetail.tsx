import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { sharedPlayer } from "../../actions/player";
import { sharedSpeech } from "../../voice";
import { Link, useParams } from "react-router";
import { clipPlaceholder, loadClip as loadClipFn, type ClipState } from "../../alerts/clips";
import { loadSnapshot as loadSnapshotFn, snapshotPlaceholder, type SnapshotState } from "../../alerts/snapshots";
import { useAuth } from "../../auth/AuthProvider";
import { db, storage } from "../../firebase/app";
import { decodeBoxes } from "../../rules/boxCodec";
import { BoxOverlay } from "../hub/BoxOverlay";
import { boxLabels } from "../hub/boxes";
import { ackEvent, type watchEvent as watchEventFn } from "../../rules/eventsRepo";
import { DEFAULT_SETTINGS, type AckKind, type EventDoc } from "../../rules/model";
import type { Household } from "../../household/household";
import { watchProfiles as watchProfilesFn, type ProfileDoc } from "../../household/members";
import { Countdown } from "./Countdown";
import { clockTime } from "./escalation";
import { reachedNoPhone } from "./noPhone";
import { Empty, ErrorState, Loading } from "../shell/states";
import { HouseholdError } from "../../household/HouseholdError";
import { useHousehold } from "../../household/useHousehold";
import { ago } from "../hub/format";
import { useNow } from "./AlertsScreen";
import { useEvent } from "./useEvent";
import "./alerts.css";
import { playUiSound } from "../uiSounds";

export type DetailDeps = {
  /** Household id to use directly; otherwise it is resolved with useHousehold. */
  hid?: string;
  watchEvent?: typeof watchEventFn;
  ack?: (hid: string, eventId: string, kind: AckKind) => Promise<void>;
  loadSnapshot?: (path: string) => Promise<SnapshotState>;
  loadClip?: (path: string) => Promise<ClipState>;
  now?: () => number;
  /** Says the alert text on this device (P35). Default: shared player + speech cache. */
  speak?: (text: string) => Promise<void>;
  /** Used with `hid`; otherwise it comes from useHousehold. Default: no members, default settings. */
  household?: DetailHousehold;
  watchProfiles?: typeof watchProfilesFn;
};

type DetailHousehold = Pick<Household, "members" | "settings" | "myRole">;
const NO_HOUSEHOLD: DetailHousehold = { members: {}, settings: DEFAULT_SETTINGS, myRole: "primary" };

async function speakHere(text: string): Promise<void> {
  const player = sharedPlayer();
  await player.unlock(); // the click is the gesture Chrome needs
  const { key, bytes } = await sharedSpeech().get(text);
  const r = await player.playBytes(`speak:${key}`, bytes);
  if (r.result === "blocked") throw new Error("sound is off in this tab");
}

const ackLabel = { seen: "Seen", false_alarm: "False alarm" } as const;

/** Opened by the push notification: /alerts/<hid>/<eventId>. */
export function AlertDetail({ deps = {} }: { deps?: DetailDeps }) {
  if (deps.hid !== undefined) return <DetailBody myHid={deps.hid} household={deps.household ?? NO_HOUSEHOLD} deps={deps} />;
  return <WithHousehold deps={deps} />;
}

function WithHousehold({ deps }: { deps: DetailDeps }) {
  const { user } = useAuth();
  const household = useHousehold(user);
  if (household.status === "ready") return <DetailBody myHid={household.household.id} household={household.household} deps={deps} />;
  return (
    <div className="alert-detail">
      <Link to="/alerts" className="back-link">All alerts</Link>
      {household.status === "error" ? <HouseholdError state={household} /> : <Loading label="Loading household…" />}
    </div>
  );
}

/** Display names of the household's secondary members; none for guests (the rules refuse them). */
function useBackups(
  hid: string,
  household: DetailHousehold,
  anonymous: boolean,
  viewer: string,
  watch: typeof watchProfilesFn,
): { uid: string; name: string }[] | null {
  const backups = Object.keys(household.members).filter((id) => household.members[id] === "secondary" && id !== viewer);
  const key = backups.join(",");
  // null until the first answer, so the escalation box never shows a placeholder that then flips to a name (P43).
  const [profiles, setProfiles] = useState<{ key: string; list: ProfileDoc[] } | null>(null);
  useEffect(() => {
    if (!hid || anonymous || !key) return;
    return watch(db, hid, (list) => setProfiles({ key, list }), () => setProfiles({ key, list: [] }));
  }, [hid, anonymous, key, watch]);
  if (anonymous || !key) return [];
  if (!hid || profiles?.key !== key) return null;
  return backups.map((id) => ({ uid: id, name: profiles.list.find((p) => p.uid === id)?.displayName ?? "" }));
}

function DetailBody({ myHid, household, deps }: { myHid: string; household: DetailHousehold; deps: DetailDeps }) {
  const { hid = "", eventId = "" } = useParams();
  const { user } = useAuth();
  const uid = user?.uid;
  const mine = !!uid && !!myHid && hid === myHid;
  // Never subscribe to another household's event; the rules would refuse it anyway.
  const state = useEvent(mine ? hid : "", eventId, deps.watchEvent);
  const now = useNow(deps.now);
  const ack = deps.ack ?? ((h: string, id: string, kind: AckKind) => ackEvent(db, h, id, uid ?? "", kind));
  const load = deps.loadSnapshot ?? ((p: string) => loadSnapshotFn(storage, p));
  const loadClip = deps.loadClip ?? ((p: string) => loadClipFn(storage, p));
  const anonymous = !user || !!user.isAnonymous;
  const backups = useBackups(mine ? hid : "", household, anonymous, uid ?? "", deps.watchProfiles ?? watchProfilesFn);
  const countdown = (ev: EventDoc) =>
    backups && <Countdown event={ev} household={household} backups={backups} viewerUid={uid ?? ""} clock={deps.now} now={now} />;

  let body;
  if (!mine) body = <ErrorState message="This alert belongs to another account." />;
  else if (state.status === "loading") body = <Loading label="Loading alert…" />;
  else if (state.status === "missing") body = <Empty title="This alert no longer exists." />;
  else if (state.status === "error") body = <ErrorState message={`Couldn't load this alert: ${state.message}`} />;
  else body = <Body event={state.event} now={now} ack={ack} load={load} loadClip={loadClip} hid={hid} speak={deps.speak ?? speakHere} countdown={countdown} />;

  return (
    <div className="alert-detail">
      <Link to="/alerts" className="back-link">All alerts</Link>
      {body}
    </div>
  );
}

const pct = (c: number) => `${Math.round(c * 100)}%`;

/** "On-device: match 82% · Cloud: confirmed 91%"; a missing side reads as a dash. */
/** P78 (decision 10): where it was decided, as teal → blue chips with the scores. */
function Verdicts({ ev }: { ev: EventDoc }) {
  const d = ev.device ? `On the laptop${ev.device.match ? "" : ": no match"} · ${pct(ev.device.confidence)}` : null;
  const c = ev.cloud ? `${ev.cloud.match ? "Cloud confirmed" : "Cloud said no"} · ${pct(ev.cloud.confidence)}` : null;
  if (!d && !c) return null;
  return (
    <p className="verdicts">
      {d && <span className="badge where-badge where-device">{d}</span>}
      {d && c && <span aria-hidden="true"> → </span>}
      {c && <span className="badge where-badge where-cloud">{c}</span>}
    </p>
  );
}

const CHECKIN_LABEL = {
  ok: "Check-in: says they're OK",
  "no-answer": "Check-in: no answer",
  "needs-help": "Check-in: asked for help",
} as const;
const CHECKIN_PENDING_MS = 60_000;

/** P34: the voice check-in after a fall: its outcome and what was said, or "checking in" while it runs. */
function CheckinLine({ ev, now }: { ev: EventDoc; now: number }) {
  if (ev.checkin) {
    return (
      <div className={`checkin checkin-${ev.checkin.outcome}`}>
        <p className="checkin-outcome">{CHECKIN_LABEL[ev.checkin.outcome]}</p>
        {ev.checkin.transcript && <p className="checkin-transcript">{`Heard: ${ev.checkin.transcript}`}</p>}
      </div>
    );
  }
  const created = ev.createdAt?.toMillis() ?? now;
  if (ev.ruleId === "person-fallen" && now - created < CHECKIN_PENDING_MS) {
    return <p className="checkin muted">Checking in by voice…</p>;
  }
  return null;
}

type BodyProps = {
  event: EventDoc;
  now: number;
  ack: NonNullable<DetailDeps["ack"]>;
  load: NonNullable<DetailDeps["loadSnapshot"]>;
  loadClip: NonNullable<DetailDeps["loadClip"]>;
  hid: string;
  speak: NonNullable<DetailDeps["speak"]>;
  countdown: (ev: EventDoc) => ReactNode;
};

function ReadAloud({ text, speak }: { text: string; speak: BodyProps["speak"] }) {
  const [speaking, setSpeaking] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const go = () => {
    setSpeaking(true);
    setErr(null);
    speak(text)
      .catch((e: unknown) => setErr(e instanceof Error ? e.message : String(e)))
      .finally(() => setSpeaking(false));
  };
  return (
    <p className="read-aloud">
      <button type="button" className="link" onClick={go} disabled={speaking}>
        {speaking ? "Speaking…" : "Read aloud"}
      </button>
      {err && <span className="error"> Couldn't read it aloud: {err}</span>}
    </p>
  );
}


function Body({ event: ev, now, ack, load, loadClip, hid, speak, countdown }: BodyProps) {
  const snap: SnapshotState = useStoredMedia(ev.snapshotPath, load, { kind: snapshotPlaceholder(ev, now) });
  const clip: ClipState = useStoredMedia(ev.clipPath, loadClip, { kind: clipPlaceholder(ev, now) });
  const boxes = useMemo(() => decodeBoxes(ev.cloud?.boxes), [ev.cloud?.boxes]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const send = (kind: AckKind) => {
    setBusy(true);
    setError(null);
    ack(hid, ev.id, kind)
      .then(() => {
        if (kind === "seen") playUiSound("seen-it");
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)))
      .finally(() => setBusy(false));
  };

  const at = ev.createdAt ? ev.createdAt.toMillis() : null;
  return (
    <>
      <div className={`alert-block${ev.severity === "critical" ? " crit" : ""}`}>
        <header className={`alert-head sev-${ev.severity}`}>
          {ev.severity === "critical" && <span className="sr-only">Critical alert</span>}
          <p className="alert-meta">
            {ev.room} · {at !== null ? `${clockTime(at)} · ${ago(at, now)}` : "just now"}
          </p>
          <h1>{ev.ruleName}</h1>
          {ev.alertText && <p className="alert-text">{ev.alertText}</p>}
        </header>
        <div className="alert-media">
          {clip.kind === "loaded" ? (
            <video
              src={clip.url}
              poster={snap.kind === "loaded" ? snap.url : undefined}
              controls
              muted
              loop
              playsInline
              aria-label={`Clip: ${ev.ruleName} in ${ev.room}`}
            />
          ) : (
            <div className="snapshot">
              {snap.kind === "loaded" && (
                <>
                  {/* P75: one frame and one img either way, so boxes arriving never reload the picture. */}
                  <div className="snapshot-frame">
                    <img src={snap.url} alt={`Snapshot: ${ev.ruleName} in ${ev.room}`} width={1280} height={720} />
                    {/* The image is shown whole (not cropped), so plain 0..1000 percentages line up. */}
                    {boxes.length > 0 && <BoxOverlay boxes={boxes} video={null} fit="whole" />}
                  </div>
                  {boxes.length > 0 && <p className="box-caption">{`Boxes from the cloud check: ${boxLabels(boxes)}`}</p>}
                </>
              )}
              {snap.kind === "uploading" && <p className="media-note">The picture is on its way…</p>}
              {snap.kind === "stayed-home" && <p className="media-note">No snapshot: this event's picture stayed on your devices.</p>}
              {snap.kind === "expired" && <p className="media-note">Snapshot expired (deleted after 7 days).</p>}
              {snap.kind === "error" && <p className="media-note">Couldn't load the snapshot: {snap.message}</p>}
            </div>
          )}
          {clip.kind === "uploading" && <p className="media-note clip">The video clip is on its way…</p>}
          {clip.kind === "expired" && <p className="media-note clip">Clip expired (deleted after 7 days).</p>}
          {clip.kind === "error" && <p className="media-note clip">Couldn't load the clip: {clip.message}</p>}
        </div>
        {countdown(ev)}
      </div>
      {reachedNoPhone(ev) && (
        <p className="banner warn no-phone" role="status">
          No phone got this alert. Alerts aren't turned on on a main contact's phone.
        </p>
      )}
      <CheckinLine ev={ev} now={now} />
      <Verdicts ev={ev} />
      {ev.alertText && <ReadAloud text={ev.alertText} speak={speak} />}
      {error && <p className="error">Couldn't save: {error}</p>}
      {ev.ack ? (
        <p className="acked">
          Marked {ackLabel[ev.ack.kind]} {ago(ev.ack.at ? ev.ack.at.toMillis() : now, now)}
        </p>
      ) : (
        <div className="ack-buttons alert-answers">
          <button className="primary" disabled={busy} onClick={() => send("seen")}>Seen it</button>
          <button disabled={busy} onClick={() => send("false_alarm")}>False alarm</button>
        </div>
      )}
    </>
  );
}

type Stored = { kind: "loaded"; url: string } | { kind: "uploading" } | { kind: "error"; message: string } | { kind: string };

/** Loads a stored snapshot or clip; revokes its object URL when it changes and on unmount. */
function useStoredMedia<S extends Stored>(path: string | null, load: (path: string) => Promise<S>, placeholder: S): S {
  const [loaded, setLoaded] = useState<{ path: string; state: S } | null>(null);
  // The loader is often a fresh closure per render; keep the latest in a ref so the
  // effect (and the object URL it owns) depends only on the path.
  const loadRef = useRef(load);
  loadRef.current = load;
  useEffect(() => {
    if (!path) return;
    let live = true;
    let url: string | null = null;
    loadRef
      .current(path)
      .catch((e: unknown) => ({ kind: "error", message: e instanceof Error ? e.message : String(e) }) as S)
      .then((s) => {
        if (s.kind === "loaded") url = (s as { url: string }).url;
        if (live) setLoaded({ path, state: s });
        else if (url) URL.revokeObjectURL(url);
      });
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [path]);

  if (!path) return placeholder;
  if (loaded && loaded.path === path) return loaded.state;
  return { kind: "uploading" } as S;
}
