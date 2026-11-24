import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { Link } from "react-router";
import { useAuth } from "../../auth/AuthProvider";
import { db } from "../../firebase/app";
import { useHousehold } from "../../household/useHousehold";
import { HouseholdError } from "../../household/HouseholdError";
import type { watchEvents as watchEventsFn } from "../../rules/eventsRepo";
import type { EventDoc, HouseholdSettings, Severity } from "../../rules/model";
import type { watchRules as watchRulesFn } from "../../rules/rulesRepo";
import type { scanDevices } from "../../sources/local";
import { firestoreSourcesRepo, SourceManager } from "../../sources/manager";
import type { startPipeline } from "../../triggers/pipeline";
import { sharedPlayer, type SoundPlayer, type SoundRef } from "../../actions/player";
import { firebaseSoundResolver } from "../../actions/soundsRepo";
import type { CustomRuleInput } from "../../rules/model";
import { AddSourcePanel } from "./AddSourcePanel";
import { CloudStopBanner } from "./CloudStopBanner";
import { ReadAloudToggle, SoundBanners, SoundIndicator } from "./SoundBanners";
import { NoPhoneBanner } from "./NoPhoneBanner";
import { firebaseSoundsRepo, SoundsPanel, useSounds, type SoundsRepo } from "./SoundsPanel";
import { TestActionsPanel } from "./TestActionsPanel";
import { Empty, Loading } from "../shell/states";
import { useActionRunner, type UseActionRunnerOpts } from "./useActionRunner";
import { useCheckin } from "./useCheckin";
import { simulateFall } from "../../checkin/simulate";
import { createEvent } from "../../rules/eventsRepo";
import { EventTimeline, isOpenAlert } from "./EventTimeline";
import { isFake } from "./fakeRouter";
import { HybridStrip, ModelStatus } from "./HybridStrip";
import { awakeSourceId, holdAwake, type AwakeHold } from "./awake";
import { cloudIceServers } from "../../sources/webrtc/cloudIceServers";
import { canPairPhone, registerPhoneSources } from "./phoneSources";
import type { HubRouter } from "./routerPort";
import { SourceTile } from "./SourceTile";
import { latestBoxes } from "./boxes";
import { useBoxToggle } from "./useBoxToggle";
import { useEvents } from "./useEvents";
import { RulesDrawer } from "./rules/RulesDrawer";
import { firebaseRulesRepo, type RulesRepo } from "./rules/rulesRepoPort";
import { useRules } from "./rules/useRules";
import { useHubRouter, useOwnedRouter, pickRouter } from "./useHubRouter";
import { useHubSources, type HubSourceManager } from "./useHubSources";
import { tileVerdict } from "./verdict";
import { defaultTextAssistant, useTextTally, type TextAssistant, type TextTally } from "../../inference/text";
import { DigestCard } from "./digest/DigestCard";
import { digestWindowStart, useLastSeen, type ListEvents } from "./digest/window";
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
};

const ALERT_WINDOW_MS = 10 * 60_000;

/** The laptop hub: hybrid strip, source tiles, live event timeline. */
export function HubScreen({ deps }: { deps?: Deps }) {
  if (deps) return <HubBody {...deps} />;
  return <WithHousehold />;
}

function WithHousehold() {
  const { user } = useAuth();
  const household = useHousehold(user);
  const uid = user?.uid;
  if (household.status === "error") return <HouseholdError state={household} />;
  if (household.status !== "ready" || !uid) return <Loading label="Loading household…" />;
  if (household.household.id !== uid) {
    return (
      <p className="muted">
        You're a member of this household. The hub runs on the owner's account. <Link to="/alerts">View alerts</Link>
      </p>
    );
  }
  return <OwnerHub uid={uid} settings={household.household.settings} canPairPhone={canPairPhone(household.household)} />;
}

/** Only the owner runs the hub: the source manager and router are built here, never for a member. */
function OwnerHub({ uid, settings, canPairPhone: canPair }: { uid: string; settings?: HouseholdSettings; canPairPhone: boolean }) {
  const routerState = useRef("");
  const manager = useMemo(() => {
    const m = new SourceManager(firestoreSourcesRepo(db, uid));
    registerPhoneSources(m, { db, uid, routerState, iceServers: cloudIceServers });
    return m;
  }, [uid]);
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

function alertFor(sourceId: string, events: EventDoc[], now: number): Severity | null {
  const e = events.find((x) => x.sourceId === sourceId);
  if (!e || !isOpenAlert(e)) return null;
  const at = e.createdAt ? e.createdAt.toMillis() : now;
  return now - at <= ALERT_WINDOW_MS ? e.severity : null;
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
  const textCounts = useTextTally(digest?.tally);
  const [adding, setAdding] = useState(false);
  const [showSounds, setShowSounds] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const player = injectedPlayer ?? sharedPlayer();
  const resolve = useMemo(() => resolveSound ?? firebaseSoundResolver(hid), [resolveSound, hid]);
  const runner = useActionRunner({ router, manager, hid, player, resolve, speech });
  const checkin = useCheckin({ router, manager, hid });
  const uploads = useSounds(hid, soundsRepo);
  const debugActions =
    new URLSearchParams(search ?? (typeof location !== "undefined" ? location.search : "")).get("debug") === "actions";

  const evs = events.status === "ready" ? events.events : [];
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
  const decisions = snap.connected ? snap.recent : null;
  const Banner = router.Banner;
  // undefined only in test DOMs; every browser defines it.
  const insecure = typeof window !== "undefined" && window.isSecureContext === false;
  const paused = snap.model.state !== "available" && snap.state !== "cloud-vision";

  const alerts = new Map(hub.sources.map((v) => [v.source.id, alertFor(v.source.id, evs, now)] as const));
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
  const awake = held?.id ?? null;

  return (
    <div className="hub">
      <h1 className="sr-only">Hub</h1>
      <div className="hub-bar" role="group" aria-label="Hub">
        <ModelStatus snap={snap} fake={isFake(router)} />
        <span className="spacer" />
        <SoundIndicator player={player} />
        <ReadAloudToggle />
        <button onClick={() => (showRules ? setCloseRules((n) => n + 1) : setShowRules(true))} aria-expanded={showRules}>
          Rules
        </button>
        <button onClick={() => setShowSounds((v) => !v)} aria-expanded={showSounds}>
          Sounds
        </button>
        {!adding && (
          <button className="primary" onClick={() => setAdding(true)}>
            + Add a camera
          </button>
        )}
      </div>
      <HybridStrip snap={snap} text={textCounts} />
      {showRules && (
        <RulesDrawer
          state={rulesState}
          repo={repo}
          sources={hub.sources.map((v) => v.source)}
          liveSources={hub.sources.filter((v) => v.status === "live").map((v) => v.source)}
          uploads={uploads}
          nano={snap.model}
          onPreview={(sound) => void resolve(sound).then((ref) => player.play(ref)).catch((e: unknown) => setError(String(e)))}
          onPreviewSpeak={(text) =>
            void runner?.speakNow(text).then((r) => {
              if (r === "error") setError("Couldn't speak that phrase; see the action log (?debug=actions).");
            })
          }
          onClose={() => setShowRules(false)}
          closeRequest={closeRules}
        />
      )}
      <div className="hub-banners">
        <SoundBanners player={player} runner={runner} />
        <NoPhoneBanner events={evs} />
        {insecure && (
          <p className="banner warn">
            This hub page isn't a secure context (open it at http://localhost), so audio checks, ping and the hub lock won't work.
          </p>
        )}
        {(hidden || hub.throttled) && <p className="banner warn">Keep this tab visible — camera checks slow down when it's hidden.</p>}
        {Banner ? <Banner /> : paused && <p className="banner">On-device AI isn't ready on this hub, so cameras are not being checked.</p>}
        <CloudStopBanner tick={snap.recent} deviceChecks={snap.model.state === "available"} vision={snap.state === "cloud-vision"} />
        {snap.error && <p className="banner error">Couldn't start the hub: {snap.error}</p>}
        {hub.loadError && <p className="banner error">Couldn't load sources: {hub.loadError}</p>}
        {error && (
          <p className="banner error">
            {error} <button className="link" onClick={() => setError(null)}>Dismiss</button>
          </p>
        )}
      </div>
      <div className="hub-main">
        <section className="hub-sources" aria-label="Cameras and mics">
          <h2 className="sr-only">Cameras &amp; mics</h2>
          {showSounds && (
            <SoundsPanel
              hid={hid}
              uid={hid}
              canEdit
              player={player}
              resolve={resolve}
              repo={soundsRepo}
              onClose={() => setShowSounds(false)}
            />
          )}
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
          {hub.sources.length === 0 && !adding && (
            <Empty
              art={<EmptyHubPicture />}
              title="No cameras or mics yet."
              hint="Add this laptop's camera, a phone, or a video file to start watching."
              action={{ label: "Add a camera", onClick: () => setAdding(true) }}
            />
          )}
          <div className="tiles" data-count={Math.min(hub.sources.length, 3)}>
            {hub.sources.map((v) => (
              <BoxedSourceTile
                key={v.source.id}
                router={router}
                boxes={latestBoxes(snap.connected ? snap.latestBoxes : null, v.source.id)}
                nanoPath={snap.state === "running"}
                view={v}
                verdict={tileVerdict(v.source, decisions, evs, rules)}
                alert={alerts.get(v.source.id) ?? null}
                awake={v.source.id === awake}
                now={now}
                hid={hid}
                onRetry={() => hub.retry(v.source.id)}
                onPickFile={(f) => hub.provideFile(v.source.id, f)}
                onRemove={() => void hub.remove(v.source.id).catch((e: unknown) => setError(String(e)))}
              />
            ))}
          </div>
        </section>
        <div className="hub-side">
          {digest && <DigestCard hid={hid} since={digestSince} assistant={digest.assistant} list={digest.list} />}
          <EventTimeline state={events} rules={rules} now={now} />
        </div>
      </div>
    </div>
  );
}
