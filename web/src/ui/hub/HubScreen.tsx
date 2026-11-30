import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { Link } from "react-router";
import { useAuth } from "../../auth/AuthProvider";
import { db } from "../../firebase/app";
import { useHousehold } from "../../household/useHousehold";
import { DemoEmptyHubAction } from "../../demo/DemoEmptyHubAction";
import { demoTileExtra } from "../../demo/DemoShuffle";
import { HouseholdError } from "../../household/HouseholdError";
import type { watchEvents as watchEventsFn } from "../../rules/eventsRepo";
import type { AckKind, EventDoc, HouseholdSettings } from "../../rules/model";
import type { watchRules as watchRulesFn } from "../../rules/rulesRepo";
import type { scanDevices } from "../../sources/local";
import { firestoreSourcesRepo, SourceManager } from "../../sources/manager";
import type { startPipeline } from "../../triggers/pipeline";
import { sharedPlayer, type SoundPlayer, type SoundRef } from "../../actions/player";
import { firebaseSoundResolver } from "../../actions/soundsRepo";
import type { CustomRuleInput } from "../../rules/model";
import { AddSourcePanel } from "./AddSourcePanel";
import { CloudStopBanner } from "./CloudStopBanner";
import { cardBadges } from "./badges";
import { browserKV, CloudCaps, cloudStop, setGuestCaps } from "../../inference/router/cap";
import { OWN_CAMERA_ID } from "../../sources/ownCamera";
import { SirenNotice, SoundSettings, SoundOffChip } from "./SoundBanners";
import { HeaderPortal, HeaderSettings } from "../shell/HeaderSlot";
import { PlusIcon } from "../shell/icons";
import { NoPhoneBanner } from "./NoPhoneBanner";
import { firebaseSoundsRepo, useSounds, type SoundsRepo } from "./sounds";
import { TestActionsPanel } from "./TestActionsPanel";
import { Empty, Loading } from "../shell/states";
import { useActionRunner, type UseActionRunnerOpts } from "./useActionRunner";
import { useCheckin } from "./useCheckin";
import { useAlarmShortcut } from "./useAlarmShortcut";
import { simulateFall } from "../../checkin/simulate";
import { ackEvent, createEvent } from "../../rules/eventsRepo";
import { EventTimeline } from "./EventTimeline";
import { isFake } from "./fakeRouter";
import { ModelStatus } from "./HybridPanel";
import { StatusStrip } from "./StatusStrip";
import { alarmFor, hubStatus, supersededFires, tileAlert } from "./hubState";
import { awakeSourceId, holdAwake, type AwakeHold } from "./awake";
import { cloudIceServers } from "../../sources/webrtc/cloudIceServers";
import { canPairPhone, registerPhoneSources } from "./phoneSources";
import type { HubRouter } from "./routerPort";
import { SourceTile } from "./SourceTile";
import { latestBoxes } from "./boxes";
import { useBoxToggle } from "./useBoxToggle";
import { useEvents } from "./useEvents";
import { RulesDrawer } from "./rules/RulesDrawer";
import { RulesCard } from "./rules/RulesCard";
import { firebaseRulesRepo, type RulesRepo } from "./rules/rulesRepoPort";
import { useRules } from "./rules/useRules";
import { useHubRouter, useOwnedRouter, pickRouter } from "./useHubRouter";
import { useHubSources, type HubSourceManager } from "./useHubSources";
import { tileVerdict, type TileVerdict } from "./verdict";
import { defaultTextAssistant, useTextTally, type TextAssistant, type TextTally } from "../../inference/text";
import { DigestCard } from "./digest/DigestCard";
import { DemoChecklist } from "../../demo/DemoChecklist";
import { digestWindowStart, useLastSeen, wasAway, type ListEvents } from "./digest/window";
import "./hub.css";
import { EmptyHubPicture } from "../art/pictures";

type Deps = {
  manager: HubSourceManager;
  router: HubRouter;
  hid: string;
  settings?: HouseholdSettings;
  start?: typeof startPipeline;
  watchEvents?: typeof watchEventsFn;
  watchRules?: typeof watchRulesFn;
  scan?: typeof scanDevices;
  /** False for a guest household (default true). */
  canPairPhone?: boolean;
  /** Mirrors the router state so only the tab holding the hub lock answers a phone. */
  routerState?: RefObject<string>;
  /** P12 sound actions; default to the tab's shared player and Firebase. */
  player?: SoundPlayer;
  resolveSound?: (id: string) => Promise<SoundRef>;
  /** Spoken phrases (P35). Default: the tab's Firebase AI Logic TTS cache. */
  speech?: UseActionRunnerOpts["speech"];
  soundsRepo?: SoundsRepo;
  createRule?: (input: CustomRuleInput) => Promise<string>;
  /** P15 rules editor writes; defaults to Firebase for `hid`. */
  rulesRepo?: RulesRepo;
  /** Defaults to `location.search`; `?debug=actions` shows the Test actions panel. */
  search?: string;
  /** P36 away digest and Ask box; absent: not shown (tests that don't exercise it). */
  digest?: { assistant: TextAssistant; list?: ListEvents; tally?: TextTally; storage?: Storage };
  /** "Seen it" / "False alarm" from an alarm tile; defaults to the phone's ackEvent, as the owner. */
  ack?: (eventId: string, kind: AckKind) => Promise<void>;
  /** Slot for a first-run action under the empty hub's "Add a camera" (P14's "Try the demo"). */
  emptyExtra?: ReactNode;
  /** P84: a guest (demo) household: its demo cameras get "Shuffle clip". */
  demo?: boolean;
};

/** The laptop hub: status strip (with the path of light), source tiles, live event timeline. */
export function HubScreen({ deps }: { deps?: Deps }) {
  if (deps) return <HubBody {...deps} />;
  return <WithHousehold />;
}

function WithHousehold() {
  const { user } = useAuth();
  const household = useHousehold(user);
  const uid = user?.uid;
  // P125: a guest (demo) hub counts its cloud frames in the demo budgets (10 for the clips, 10 for the guest's camera).
  const guest = household.status === "ready" && !!household.household.anonymous;
  useEffect(() => {
    setGuestCaps(guest);
    return () => setGuestCaps(false);
  }, [guest]);
  if (household.status === "error") return <HouseholdError state={household} />;
  if (household.status !== "ready" || !uid) return <Loading label="Loading…" />;
  if (household.household.id !== uid) {
    return (
      <p className="muted">
        You get this hub's alerts. The hub runs on the owner's account. <Link to="/alerts">View alerts</Link>
      </p>
    );
  }
  return (
    <OwnerHub
      uid={uid}
      settings={household.household.settings}
      canPairPhone={canPairPhone(household.household)}
      // P14: every guest household is a demo one; an empty one can get its demo cameras back.
      emptyExtra={household.household.anonymous ? <DemoEmptyHubAction /> : undefined}
      demo={!!household.household.anonymous}
    />
  );
}

/** Only the owner runs the hub: the source manager and router are built here, never for a member. */
function OwnerHub({
  uid,
  settings,
  canPairPhone: canPair,
  emptyExtra,
  demo = false,
}: {
  uid: string;
  settings?: HouseholdSettings;
  canPairPhone: boolean;
  emptyExtra?: ReactNode;
  /** P84: a guest (demo) household: its demo cameras get "Shuffle clip". */
  demo?: boolean;
}) {
  const routerState = useRef("");
  const manager = useMemo(() => {
    const m = new SourceManager(firestoreSourcesRepo(db, uid));
    // P81: a guest household cannot pair a phone, so it never asks getIceServers (which answers 403).
    registerPhoneSources(m, { db, uid, routerState, iceServers: canPair ? cloudIceServers : undefined });
    return m;
  }, [uid, canPair]);
  const router = useOwnedRouter(() => pickRouter(window.location.search, uid), uid);
  if (!router) return <Loading label="Starting the hub…" />;
  return (
    <HubBody
      manager={manager}
      router={router}
      hid={uid}
      settings={settings}
      canPairPhone={canPair}
      routerState={routerState}
      digest={{ assistant: defaultTextAssistant() }}
      emptyExtra={emptyExtra}
      demo={demo}
    />
  );
}

function useHidden(): boolean {
  const [hidden, setHidden] = useState(() => typeof document !== "undefined" && document.hidden);
  useEffect(() => {
    const on = () => setHidden(document.hidden);
    document.addEventListener("visibilitychange", on);
    return () => document.removeEventListener("visibilitychange", on);
  }, []);
  return hidden;
}

/** Re-render every few seconds so "12 s ago" and "just now" stay true. */
function useNow(everyMs = 5000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(t);
  }, [everyMs]);
  return now;
}

/** P72: a tile with its own "Show boxes" switch, kept in step with the router. */
function BoxedSourceTile({ router, ...p }: Parameters<typeof SourceTile>[0] & { router: HubRouter }) {
  const id = p.view.source.id;
  const [boxesOn, setBoxesOn] = useBoxToggle(id);
  useEffect(() => {
    router.setBoxes?.(id, boxesOn);
  }, [router, id, boxesOn]);
  return <SourceTile {...p} boxesOn={boxesOn} onToggleBoxes={setBoxesOn} />;
}

/** A camera nothing is checking says so, rather than "No checks yet" as if checks were coming. */
function pausedVerdict(v: TileVerdict, paused: boolean): TileVerdict {
  return paused && v.at === null && !v.lastCheckFailed ? { ...v, text: "Paused", tone: "muted" } : v;
}

function HubBody({
  manager,
  router,
  hid,
  settings,
  start,
  watchEvents,
  watchRules,
  scan,
  canPairPhone: canPair = true,
  routerState,
  player: injectedPlayer,
  resolveSound,
  speech,
  soundsRepo = firebaseSoundsRepo,
  createRule,
  rulesRepo,
  search,
  digest,
  ack: ackDep,
  emptyExtra,
  demo = false,
}: Deps) {
  const snap = useHubRouter(router);
  useEffect(() => {
    if (routerState) routerState.current = snap.state;
  }, [routerState, snap.state]);
  useEffect(() => {
    if (settings) router.setSettings?.(settings);
  }, [router, settings]);
  const hub = useHubSources(manager, router, start);
  const events = useEvents(hid, watchEvents);
  const rulesState = useRules(hid, watchRules);
  const [caps] = useState(() => new CloudCaps(browserKV()));
  const rules = useMemo(
    () => new Map((rulesState.status === "ready" ? rulesState.rules : []).map((r) => [r.id, r])),
    [rulesState],
  );
  const repo = useMemo(() => rulesRepo ?? firebaseRulesRepo(hid), [rulesRepo, hid]);
  const [showRules, setShowRules] = useState(false);
  const [closeRules, setCloseRules] = useState(0);
  const awakeHold = useRef<AwakeHold | null>(null);
  const hidden = useHidden();
  const now = useNow();
  const lastSeen = useLastSeen(hid, hidden, digest?.storage);
  // Recomputed when the tab is shown again (useLastSeen then returns when it was hidden).
  const digestSince = useMemo(() => digestWindowStart(lastSeen, Date.now()), [lastSeen]);
  // A reload is not being out: the card then reads "The last 24 hours", like a first visit.
  const away = useMemo(() => wasAway(lastSeen, Date.now()), [lastSeen]);
  const textCounts = useTextTally(digest?.tally);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const player = injectedPlayer ?? sharedPlayer();
  const soundSettings = useMemo(() => <SoundSettings player={player} />, [player]);
  const resolve = useMemo(() => resolveSound ?? firebaseSoundResolver(hid), [resolveSound, hid]);
  const runner = useActionRunner({ router, manager, hid, player, resolve, speech });
  const checkin = useCheckin({ router, manager, hid });
  const uploads = useSounds(hid, soundsRepo);
  const debugActions =
    new URLSearchParams(search ?? (typeof location !== "undefined" ? location.search : "")).get("debug") === "actions";

  const allEvents = events.status === "ready" ? events.events : [];
  // One fire, one alarm: "people present" gives way to a later unattended fire in the same room.
  const superseded = useMemo(() => supersededFires(allEvents), [allEvents]);
  const evs = useMemo(() => allEvents.filter((e) => !superseded.has(e.id)), [allEvents, superseded]);
  const [answering, setAnswering] = useState<Set<string>>(() => new Set());
  const answer = (e: EventDoc, kind: AckKind) => {
    const send = ackDep ?? ((id: string, k: AckKind) => ackEvent(db, hid, id, hid, k));
    // The fire it took over is answered with it, so the phone's list doesn't keep it open.
    // (Only those still open: the rules refuse a second answer.)
    const taken = allEvents.filter((x) => x.ack === null && superseded.get(x.id)?.id === e.id).map((x) => x.id);
    const ids = [e.id, ...taken];
    setAnswering((s) => new Set(s).add(e.id));
    runner?.ack(e.id);
    Promise.all(ids.map((id) => send(id, kind)))
      .catch((err: unknown) => {
        console.warn("ack failed", err);
        setError("Couldn't save your answer. Check the connection and try again.");
      })
      .finally(() =>
        setAnswering((s) => {
          const next = new Set(s);
          next.delete(e.id);
          return next;
        }),
      );
  };
  // An acknowledged event ("Seen it" / "False alarm") silences the siren it raised.
  useEffect(() => {
    if (!runner) return;
    for (const e of evs) if (e.ack != null) runner.ack(e.id);
  }, [runner, evs]);
  // Any click or key press on the hub page satisfies Chrome's autoplay policy. Kept armed,
  // so a context that gets suspended again later (device change) is resumed by the next gesture.
  useEffect(() => {
    const unlock = () => {
      if (player.state() === "blocked") void player.unlock().catch(() => {});
    };
    document.addEventListener("pointerdown", unlock);
    document.addEventListener("keydown", unlock);
    return () => {
      document.removeEventListener("pointerdown", unlock);
      document.removeEventListener("keydown", unlock);
    };
  }, [player]);
  // P100: A jumps to the newest alarm's "Seen it" (never while typing or in a dialog).
  useAlarmShortcut();
  const decisions = snap.connected ? snap.recent : null;
  const Banner = router.Banner;
  const Consent = router.Consent;
  // undefined only in test DOMs; every browser defines it.
  const insecure = typeof window !== "undefined" && window.isSecureContext === false;
  const paused = snap.model.state !== "available" && snap.state !== "cloud-vision";

  const alerts = new Map(hub.sources.map((v) => [v.source.id, tileAlert(v.source.id, evs, now)] as const));
  const alarming = new Set([...alerts].filter(([, sev]) => sev === "critical").map(([id]) => id));
  const liveSources = hub.sources.filter((v) => v.status === "live").map((v) => v.source);
  // Held for a full breath so the glow doesn't hop between tiles on every check (brief §5).
  const held = holdAwake(
    awakeHold.current,
    awakeSourceId(decisions, liveSources, alarming, now),
    new Set(liveSources.map((s) => s.id)),
    alarming,
    now,
  );
  awakeHold.current = held;
  // Brief §5: glow means awake. Paused cameras are not being looked at, so nothing glows.
  const awake = paused ? null : (held?.id ?? null);
  const siren = runner?.siren() ?? null;
  const sirenOnTile = !!siren && hub.sources.some((v) => alarming.has(v.source.id));
  const status = hubStatus({ snap, sources: hub.sources, events: evs, now });
  // P91: the card badges read the same cloud stop as the banner, and the rules as a list.
  const stop = cloudStop(caps, now);
  // In cloud-vision mode the cameras' frames go to the cloud, so its stop (or the daily frame limit) stops them.
  const visionStop = snap.state === "cloud-vision" ? (stop ?? caps.visionStop(now)) : null;
  const badgeHub = { videoPaused: paused, connected: snap.connected, cloudStop: stop, visionStop };
  // P125: a demo guest's two frame budgets run out apart, so each card reads the stop for its own camera.
  const tileBadgeHub = (sourceId: string) =>
    snap.state === "cloud-vision" ? { ...badgeHub, visionStop: stop ?? caps.visionStop(now, sourceId) } : badgeHub;
  const ruleList = [...rules.values()];
  // P91 critique #2: an alarming camera comes first, so its card is never below the fold.
  const tiles = [...hub.sources].sort((a, b) => Number(alarming.has(b.source.id)) - Number(alarming.has(a.source.id)));
  const empty = hub.sources.length === 0;

  return (
    <div className="hub">
      <h1 className="sr-only">Hub</h1>
      <HeaderPortal>
        <span className="hub-controls" role="group" aria-label="Hub">
          <ModelStatus snap={snap} fake={isFake(router)} />
          <span className="spacer" />
        </span>
      </HeaderPortal>
      <HeaderSettings>{soundSettings}</HeaderSettings>
      {showRules && (
        <RulesDrawer
          state={rulesState}
          repo={repo}
          sources={hub.sources.map((v) => v.source)}
          liveSources={hub.sources.filter((v) => v.status === "live").map((v) => v.source)}
          uploads={uploads}
          nano={snap.model}
          liveExample={router.describeScene ? () => router.describeScene!() : undefined}
          cameras={snap.model.state === "available" ? "laptop" : snap.state === "cloud-vision" ? "cloud" : "paused"}
          onPreview={(sound) =>
            void resolve(sound)
              .then((ref) => player.play(ref))
              .catch((e: unknown) => {
                console.warn("sound preview failed", e);
                setError("Couldn't play that sound. Turn sound on for this tab, or upload the sound again.");
              })
          }
          onPreviewSpeak={(text) =>
            void runner?.speakNow(text).then((r) => {
              if (r === "error") setError("Couldn't speak that phrase; see the action log (?debug=actions).");
            })
          }
          onUpload={(file, name) => soundsRepo.upload(hid, hid, file, name)}
          onRemoveSound={(id) => soundsRepo.remove(hid, id)}
          onClose={() => setShowRules(false)}
          closeRequest={closeRules}
        />
      )}
      <StatusStrip
        status={status}
        snap={snap}
        text={textCounts}
        rules={rules}
        actions={Banner && !empty ? <Banner /> : null}
        showPath={!empty || textCounts.device + textCounts.cloud > 0}
        sound={<SoundOffChip player={player} />}
        notices={
          <>
            <SirenNotice player={player} runner={runner} onTile={sirenOnTile} />
            {hub.loadError && (
              <p className="banner error" title={hub.loadError}>
                Couldn't load your cameras. Check the connection, then reload the page.
              </p>
            )}
            {error && (
              <p className="banner error">
                {error} <button className="link" onClick={() => setError(null)}>Dismiss</button>
              </p>
            )}
            <NoPhoneBanner events={evs} />
            <CloudStopBanner
              tick={snap.recent}
              deviceChecks={snap.model.state === "available"}
              vision={snap.state === "cloud-vision"}
              ownCamera={hub.sources.some((v) => v.source.id === OWN_CAMERA_ID)}
            />
            {insecure && (
              <p className="banner warn">
                This page isn't a secure context (open it at http://localhost), so sound checks, ping and the one-tab lock won't work.
              </p>
            )}
            {(hidden || hub.throttled) && <p className="banner warn">Keep this tab visible — camera checks slow down when it's hidden.</p>}
          </>
        }
      />
      <div className="hub-grid">
        <aside className="hub-rules-col">
          {demo && !empty && (
            // P38: the judge's path, first thing in the left column.
            <DemoChecklist
              uid={hid}
              consent={Consent ? <Consent /> : null}
              consentReady={snap.connected}
              sources={hub.sources.map((v) => v.source)}
              events={evs}
              nano={snap.model.state === "available"}
              cloudVision={snap.state === "cloud-vision"}
            />
          )}
          <RulesCard state={rulesState} open={showRules} onEdit={() => (showRules ? setCloseRules((n) => n + 1) : setShowRules(true))} />
          {!adding && !empty && (
            <button type="button" className="tile-add" onClick={() => setAdding(true)}>
              <PlusIcon />
              Add a camera
            </button>
          )}
        </aside>
        <section className="hub-sources" aria-label="Cameras and mics">
          <h2 className="sr-only">Cameras &amp; mics</h2>
          {debugActions && (
            <TestActionsPanel
              hid={hid}
              runner={runner}
              sources={hub.sources.map((v) => v.source)}
              uploads={uploads}
              createRule={createRule}
              onSimulateFall={
                checkin
                  ? (source) => simulateFall(source, { createEvent: (input) => createEvent(db, hid, input), checkin })
                  : undefined
              }
            />
          )}
          {adding && (
            <AddSourcePanel
              manager={manager}
              scan={scan}
              hid={hid}
              canPairPhone={canPair}
              statusOf={(id) => hub.sources.find((v) => v.source.id === id)?.status}
              onAdded={hub.refresh}
              onError={setError}
              onClose={() => setAdding(false)}
            />
          )}
          {empty && !adding && (
            <Empty
              art={<EmptyHubPicture />}
              title="No cameras or mics yet."
              hint={
                canPair
                  ? "Use this laptop's camera, a spare phone, or a video file."
                  : "Use this laptop's camera or a video file. Sign in with Google to pair a phone as a camera."
              }
              action={{ label: "Add a camera", onClick: () => setAdding(true) }}
              extra={emptyExtra}
            />
          )}
          {demo && !empty && (
            // P87: back to the demo camera picker with the current selection.
            <div className="demo-hub-bar">
              <Link to="/demo/cameras" className="button">
                Change cameras
              </Link>
            </div>
          )}
          <div className="tiles" hidden={empty}>
            {tiles.map((v) => (
              <BoxedSourceTile
                key={v.source.id}
                router={router}
                boxes={latestBoxes(snap.connected ? snap.latestBoxes : null, v.source.id)}
                nanoPath={snap.state === "running"}
                view={v}
                verdict={pausedVerdict(tileVerdict(v.source, decisions, evs, rules, now), paused && v.source.modalities.includes("video"))}
                alert={alerts.get(v.source.id) ?? null}
                badges={cardBadges({ view: v, rules: ruleList, decisions, events: evs, hub: tileBadgeHub(v.source.id), now })}
                awake={v.source.id === awake}
                now={now}
                hid={hid}
                onRetry={() => hub.retry(v.source.id)}
                extra={demo ? demoTileExtra(v.source.id, () => hub.retry(v.source.id)) : undefined}
                onPickFile={(f) => hub.provideFile(v.source.id, f)}
                onRemove={() =>
                  void hub.remove(v.source.id).catch((e: unknown) => {
                    console.warn("remove failed", e);
                    setError(`Couldn't remove ${v.source.name}. Check the connection and try again.`);
                  })
                }
                alarm={(() => {
                  const e = alarmFor(v.source.id, evs, now);
                  if (!e) return null;
                  return {
                    at: e.createdAt ? e.createdAt.toMillis() : null,
                    answering: answering.has(e.id),
                    siren: !!siren,
                    onAnswer: (kind: AckKind) => answer(e, kind),
                    onStopSiren: () => runner?.stopSiren(),
                  };
                })()}
              />
            ))}
          </div>
        </section>
        <div className="hub-side">
          <EventTimeline state={events} rules={rules} now={now} superseded={superseded} />
          {digest && (
            <DigestCard hid={hid} since={digestSince} assistant={digest.assistant} list={digest.list} live={evs} firstVisit={!away} />
          )}
        </div>
      </div>
    </div>
  );
}
