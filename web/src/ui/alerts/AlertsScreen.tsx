import { onMessage, type Messaging } from "firebase/messaging";
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router";
import { enablePush as enablePushFn, refreshPush as refreshPushFn, pushSupport as pushSupportFn, type PushSupport } from "../../alerts/push";
import { useAuth } from "../../auth/AuthProvider";
import { db, getMessagingIfSupported } from "../../firebase/app";
import { ackEvent, type watchEvents as watchEventsFn } from "../../rules/eventsRepo";
import type { AckKind, EventDoc } from "../../rules/model";
import { playUiSound } from "../uiSounds";
import { HouseholdError } from "../../household/HouseholdError";
import { useHousehold } from "../../household/useHousehold";
import { ago } from "../hub/format";
import { useEvents } from "../hub/useEvents";
import { PushCard } from "./PushCard";
import { clockTime } from "./escalation";
import { reachedNoPhone } from "./noPhone";
import { Empty, ErrorState, Loading } from "../shell/states";
import "./alerts.css";
import { EmptyAlertsArt } from "../art/lineArt";
import { UiSoundsSwitch } from "../UiSoundsSwitch";

export type AlertsDeps = {
  /** Household id to use directly; otherwise it is resolved with useHousehold. */
  hid?: string;
  watchEvents?: typeof watchEventsFn;
  pushSupport?: typeof pushSupportFn;
  /** Resolves the messaging instance (null when unsupported); pre-warmed on mount. */
  messaging?: () => Promise<Messaging | null>;
  enablePush?: typeof enablePushFn;
  /** Quiet token refresh for a device that already granted permission. */
  refreshPush?: typeof refreshPushFn;
  /** Subscribes to foreground pushes; resolves to an unsubscribe. */
  onForeground?: (cb: (title: string) => void) => Promise<() => void>;
  now?: () => number;
  /** "Seen it" from the list (P78); defaults to ackEvent. */
  ack?: (hid: string, eventId: string, kind: AckKind) => Promise<void>;
};

async function defaultOnForeground(cb: (title: string) => void): Promise<() => void> {
  const m = await getMessagingIfSupported();
  if (!m) return () => {};
  return onMessage(m, (p) => cb(p.notification?.title ?? "Hearthguard alert"));
}

/** Re-render every few seconds so "12 s ago" stays true. */
export function useNow(clock: () => number = Date.now, everyMs = 5000): number {
  const [now, setNow] = useState(() => clock());
  useEffect(() => {
    const t = setInterval(() => setNow(clock()), everyMs);
    return () => clearInterval(t);
  }, [clock, everyMs]);
  return now;
}

const ackLabel = { seen: "Seen", false_alarm: "False alarm" } as const;

/** The caregiver's phone: push card, foreground banner and the alert feed. */
export function AlertsScreen({ deps = {} }: { deps?: AlertsDeps }) {
  if (deps.hid !== undefined) return <AlertsBody hid={deps.hid} deps={deps} />;
  return <WithHousehold deps={deps} />;
}

function WithHousehold({ deps }: { deps: AlertsDeps }) {
  const { user } = useAuth();
  const household = useHousehold(user);
  if (household.status === "error") return <HouseholdError state={household} />;
  if (household.status !== "ready") return <Loading label="Loading household…" />;
  return <AlertsBody hid={household.household.id} deps={deps} />;
}

function AlertsBody({ hid, deps }: { hid: string; deps: AlertsDeps }) {
  const { user } = useAuth();
  const uid = user?.uid ?? "";
  const {
    watchEvents,
    pushSupport = pushSupportFn,
    messaging = getMessagingIfSupported,
    enablePush = enablePushFn,
    refreshPush = refreshPushFn,
    onForeground = defaultOnForeground,
    now: clock,
  } = deps;
  const ack = deps.ack ?? ((h: string, id: string, kind: AckKind) => ackEvent(db, h, id, uid, kind));
  const events = useEvents(hid, watchEvents);
  const now = useNow(clock);
  const [support, setSupport] = useState<PushSupport | null>(null);
  const [enableError, setEnableError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);

  // Pre-warm: resolve messaging now so the card is right before any tap.
  useEffect(() => {
    let live = true;
    messaging().then(
      (m) => {
        if (!live) return;
        const next = pushSupport({
          Notification: globalThis.Notification,
          serviceWorker: typeof navigator === "undefined" ? undefined : navigator.serviceWorker,
          messagingSupported: m !== null,
        });
        setSupport(next);
        // Permission alone does not mean a registered token: re-register quietly.
        if (next === "granted" && hid && uid) {
          setPending(true);
          refreshPush(hid, uid)
            .catch((e: unknown) => live && setEnableError(e instanceof Error ? e.message : String(e)))
            .finally(() => live && setPending(false));
        }
      },
      () => live && setSupport("unsupported"),
    );
    return () => {
      live = false;
    };
  }, [messaging, pushSupport, refreshPush, hid, uid]);

  useEffect(() => {
    let live = true;
    let unsub: (() => void) | undefined;
    onForeground((title) => setBanner(`New alert: ${title}`)).then((u) => {
      if (live) unsub = u;
      else u();
    }, () => {});
    return () => {
      live = false;
      unsub?.();
    };
  }, [onForeground]);

  const enable = useCallback(() => {
    setEnableError(null);
    setPending(true);
    enablePush(hid, uid)
      .then(setSupport, (e: unknown) => setEnableError(e instanceof Error ? e.message : String(e)))
      .finally(() => setPending(false));
  }, [enablePush, hid, uid]);

  return (
    <div className="alerts">
      <h1>Alerts</h1>
      {banner && (
        <p className="banner warn" role="status">
          {banner} <button className="link" onClick={() => setBanner(null)}>Dismiss</button>
        </p>
      )}
      {support && <PushCard support={support} onEnable={enable} error={enableError} pending={pending} />}
      {events.status === "loading" && <Loading label="Loading alerts…" />}
      {events.status === "error" && <ErrorState message={`Couldn't load alerts: ${events.message}`} onRetry={events.retry} />}
      {events.status === "ready" && events.events.length === 0 && (
        <Empty title="No alerts yet." hint="When something needs your attention, it shows up here." art={<EmptyAlertsArt />} />
      )}
      {events.status === "ready" && events.events.length > 0 && (
        <Feed hid={hid} events={events.events} now={now} ack={ack} />
      )}
      <footer className="alerts-foot">
        <UiSoundsSwitch />
      </footer>
    </div>
  );
}

/** Where the decision was made: on the home's laptop hub, or confirmed / heard in the cloud. */
export function whereLabel(e: EventDoc): { text: "On the laptop" | "Cloud confirmed" | "Heard in the cloud"; cls: "badge-device" | "badge-cloud" } {
  if (e.cloud) return { text: e.device ? "Cloud confirmed" : "Heard in the cloud", cls: "badge-cloud" };
  return { text: "On the laptop", cls: "badge-device" };
}


/** An alert that still needs someone (P78 "Needs you"): critical, confirmed or pending-free, unanswered. */
const needsYou = (e: EventDoc) => e.severity === "critical" && !e.ack && e.status !== "pending" && e.status !== "dismissed";

/**
 * P78 (decision 9): unanswered critical alerts first, in a red "Needs you" block with "Seen it" right
 * there; everything else in a short "Earlier" list.
 */
function Feed({ hid, events, now, ack }: { hid: string; events: EventDoc[]; now: number; ack: (h: string, id: string, k: AckKind) => Promise<void> }) {
  const open = events.filter(needsYou);
  const rest = events.filter((e) => !needsYou(e));
  return (
    <>
      {open.length > 0 && (
        <section className="needs-you" aria-labelledby="needs-you">
          <h2 id="needs-you">Needs you</h2>
          <ul className="alert-list">
            {open.map((e) => (
              <AlertRow key={e.id} hid={hid} e={e} now={now} onSeen={() => ack(hid, e.id, "seen")} />
            ))}
          </ul>
        </section>
      )}
      {rest.length > 0 && (
        <section className="earlier" aria-labelledby="earlier">
          <h2 id="earlier">Earlier</h2>
          <ul className="alert-list">
            {rest.map((e) => (
              <AlertRow key={e.id} hid={hid} e={e} now={now} />
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function SeenIt({ onSeen }: { onSeen: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <button
        type="button"
        className="seen-it"
        disabled={busy}
        onClick={() => {
          setBusy(true);
          setError(null);
          onSeen().then(
            () => playUiSound("seen-it"),
            (e: unknown) => {
              setBusy(false);
              setError(`Couldn't save: ${e instanceof Error ? e.message : String(e)}`);
            },
          );
        }}
      >
        Seen it
      </button>
      {error && <p className="field-error">{error}</p>}
    </>
  );
}

function AlertRow({ hid, e, now, onSeen }: { hid: string; e: EventDoc; now: number; onSeen?: () => Promise<void> }) {
  const muted = e.status === "pending" || e.status === "dismissed";
  const open = e.severity === "critical" && !e.ack;
  const where = whereLabel(e);
  const at = e.createdAt ? e.createdAt.toMillis() : null;
  return (
    <li>
      <Link to={`/alerts/${hid}/${e.id}`} className={`alert-row sev-${e.severity}${open ? " open" : ""}${e.ack ? " answered" : ""}${muted ? " muted" : ""}`}>
        <span className="alert-row-head">
          <strong className="alert-row-title">{e.ruleName}</strong> <span className="muted">{e.room}</span>
        </span>
        {e.alertText && <span className="alert-text">{e.alertText}</span>}
        <span className="alert-meta tabular">{at === null ? "just now" : `${clockTime(at)} · ${ago(at, now)}`}</span>
        <span className="alert-row-tags">
          <span className={`badge ${where.cls}`}>{where.text}</span>
          {reachedNoPhone(e) && <span className="badge badge-warn">No phone alerted</span>}
          {e.ack && <span className="badge">{ackLabel[e.ack.kind]}</span>}
        </span>
      </Link>
      {onSeen && <SeenIt onSeen={onSeen} />}
    </li>
  );
}
