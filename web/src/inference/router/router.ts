// The hybrid loop (spec §5.3): trigger → one batched on-device check per frame → cloud
// confirmation for confirmInCloud rules → event. Audio goes straight to the cloud. Without
// Nano, visual checks pause until the user consents to capped cloud vision.
import { inRoom } from "../../rules/inRoom";
import { shouldUploadClip } from "../../alerts/clips";
import { shouldUploadSnapshot } from "../../alerts/snapshots";
import { CooldownGate } from "../../rules/cooldown";
import { rulesForSource } from "../../rules/merge";
import {
  DEFAULT_SETTINGS,
  type Action,
  roomKey,
  type CloudVerdict,
  type EventInput,
  type HouseholdSettings,
  type PresenceDoc,
  type Rule,
  type Source,
} from "../../rules/model";
import { PresenceTracker } from "../../rules/presence";
import { StillnessTracker } from "../../rules/stillness";
import type { LiveSource } from "../../sources/types";
import type { FrameCandidate, Pipeline } from "../../triggers";
import { cloudFramesFor, decide, toCloudVerdict, type Box, type CloudVerifier } from "../cloud";
import { encodeBoxes } from "../../rules/boxCodec";
import { AudioCoordinator } from "./audio";
import { blobToBase64 as defaultBlobToBase64, framesFromBlobs } from "./blob";
import { CloudCaps, cloudStop, STOP_REASON, VISION_INTERVAL_MS, VisionConsent, type CloudStop, type Consent, type KV } from "./cap";
import type { ClipRecorder } from "./clipRecorder";
import { VisualDecider, type VisualCandidate } from "./decisions";
import { DEVICE_TIMEOUT_MS, TimeoutError, type FrameRunner, type NanoAvailability } from "./deviceModel";
import { buildDevicePrompt, buildQuestions, isDeviceMatch, parseDeviceReply, type DeviceAnswer } from "./devicePrompt";
import { CheckQueue, type QueueItem } from "./queue";
import { parseScene, SCENE_PROMPT } from "./scenePrompt";
import { RouterStats, type Decision, type Outcome } from "./stats";

export const CLOUD_CONCURRENCY = 2;
/** P79: cloud-vision checks in flight at once, at most one per camera; they never take the Nano slot. */
export const VISION_CONCURRENCY = 4;
/** P85: a scene call holds the Nano slot at most this long. */
export const SCENE_TIMEOUT_MS = 10_000;
/** P85: frames older than this are not described. */
export const SCENE_FRESH_MS = 30_000;
/** P85: a frame grab for the scene gives up after this long. */
export const SCENE_GRAB_MS = 3_000;
/** P85: a scene waiting for its turn on a busy hub gives up after this long; the box asks again later. */
export const SCENE_WAIT_MS = 15_000;
export const AVAILABILITY_POLL_MS = 60_000;

export type RouterRepos = {
  createEvent(input: EventInput): Promise<string>;
  recordCloudVerdict(id: string, cloud: CloudVerdict, status: "confirmed" | "dismissed", alertText?: string): Promise<void>;
  /** `stop` (P62): the cap or the owner's pause kept the cloud from being asked. */
  failOpenEvent(id: string, alertText: string, stop?: CloudStop): Promise<void>;
  savePresence(docs: PresenceDoc[]): Promise<void>;
  loadPresence(): Promise<PresenceDoc[]>;
};

export type RouterDeps = {
  repos: RouterRepos;
  verifier: CloudVerifier;
  device: FrameRunner;
  cloudVision: FrameRunner;
  /** P85: on-device runner with the scene schema. Without it, describeScene is always null. */
  scene?: FrameRunner;
  /** P85: one JPEG from a live camera now, so the scene follows the room every few seconds. Without it, the newest pipeline frame. */
  grab?: (source: LiveSource) => Promise<Blob>;
  availability: () => Promise<NanoAvailability>;
  kv: KV;
  now?: () => number;
  setTimer?: typeof setTimeout;
  clearTimer?: typeof clearTimeout;
  blobToBase64?: (b: Blob) => Promise<string>;
  /**
   * Uploads an event's alert snapshot and sets its snapshotPath (P24); null when refused.
   * Called without awaiting, after createEvent, only for push or escalate rules.
   */
  uploadSnapshot?: (eventId: string, actions: Action[], blob: Blob) => Promise<string | null>;
  /** Records sources from the trigger for escalate rules (P26). Without it, no clips. */
  clips?: ClipRecorder;
  /** Uploads an event's escalation clip and sets its clipPath (P26); null when refused. */
  uploadClip?: (eventId: string, actions: Action[], blob: Blob) => Promise<string | null>;
};

/** An event that ended `confirmed` (created so, cloud-confirmed, or failed open): the hub runs its actions. */
/** `alertText` is the sentence written on the event (P35 reads it aloud). */
export type ConfirmedEvent = { eventId: string; rule: Rule; source: Source; at: number; alertText?: string };

export type Attached = { source: LiveSource; pipeline: Pipeline };

export type Router = {
  stats: RouterStats;
  start(): Promise<void>;
  stop(): void;
  attach(a: Attached): () => void;
  setRules(rules: Rule[]): void;
  setSettings(s: HouseholdSettings): void;
  availability(): NanoAvailability;
  /** Check Nano now (after a download) instead of waiting for the next 60 s poll. */
  refreshAvailability(): Promise<void>;
  onAvailability(cb: (a: NanoAvailability) => void): () => void;
  consent: { get(): Consent; give(): void; revoke(): void };
  /** Called once per event that ends confirmed. A throwing listener is logged, never propagated. */
  onConfirmed(cb: (e: ConfirmedEvent) => void): () => void;
  /** Ignore audio events from these sources until `untilMs` (replaces any earlier end, so a smaller value shortens it). */
  muteAudio(sourceIds: string[], untilMs: number): void;
  /** P72: ask this source's cloud checks (confirm, cloud vision) for boxes too. Forgotten on detach. */
  setBoxes(sourceId: string, on: boolean): void;
  lastFrame(sourceId: string): { personPresent: boolean; answers: DeviceAnswer[]; at: number } | null;
  /**
   * P85: a short on-device description of a camera's newest frame, for the rule box's example.
   * Runs only in the router's free moments (no check running or waiting), never in the cloud,
   * and records nothing. Null when it can't run now; the caller asks again later.
   */
  describeScene(): Promise<{ sourceId: string; sourceName: string; scene: string } | null>;
};

type Mode = "running" | "cloud-vision" | "paused";
/**
 * `recent` is captured when the candidate arrives: the camera's ring keeps only ~6 s, so
 * after a 4–6 s Nano check most of those frames would be gone (live test 2026-11-18).
 */
type Payload = { a: Attached; c: FrameCandidate; mode: Mode; recent: Blob[] };
/** An event's escalation recording, taken when the event is written (P26). */
type HeldClip = Promise<Blob | null> | null;

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
const toSource = (s: LiveSource): Source => ({ id: s.id, name: s.name, room: s.room, kind: s.kind, modalities: s.modalities });
const isFire = (r: Rule) => r.kind === "builtin" && r.detectGroup === "fire";

export function createRouter(deps: RouterDeps): Router {
  const now = deps.now ?? (() => Date.now());
  const setTimer = deps.setTimer ?? setTimeout;
  const clearTimer = deps.clearTimer ?? clearTimeout;
  const toB64 = deps.blobToBase64 ?? defaultBlobToBase64;
  const { repos, verifier } = deps;

  const stats = new RouterStats(now, (fn, ms) => setTimer(fn, ms));
  const presence = new PresenceTracker(now());
  const cooldown = new CooldownGate();
  const stillness = new StillnessTracker();
  const decider = new VisualDecider({ presence, stillness, cooldown });
  const caps = new CloudCaps(deps.kv);
  const consentStore = new VisionConsent(deps.kv);
  const queue = new CheckQueue<Payload>(now);
  const attached = new Map<string, { a: Attached; offs: (() => void)[] }>();
  const lastFrames = new Map<string, { personPresent: boolean; answers: DeviceAnswer[]; at: number }>();
  const availSubs = new Set<(a: NanoAvailability) => void>();
  const confirmedSubs = new Set<(e: ConfirmedEvent) => void>();
  const fired = new Set<string>();
  const muteUntil = new Map<string, number>();
  /** P72: sources whose hub tile shows boxes; forgotten on detach. */
  const boxSources = new Set<string>();
  /** P85: each camera's newest frame, and the scene last described for it. */
  const newest = new Map<string, { jpeg: Blob; at: number }>();
  const scenes = new Map<string, { jpeg: Blob; scene: string }>();
  let sceneTurn = 0;
  let sceneRunning = false;
  /** P85: a scene waiting for its fair turn at the Nano slot. */
  let sceneWaiting: { go(ok: boolean): void } | null = null;

  let rules: Rule[] = [];
  let settings: HouseholdSettings = DEFAULT_SETTINGS;
  let avail: NanoAvailability = "unavailable";
  let started = false;
  let stopped = false;
  let busy = false;
  let pollTimer: ReturnType<typeof setTimeout> | undefined;
  let cloudRunning = 0;
  /** P79: per camera, the forced check that lands when an open still run reaches its stillForSec. */
  const stillTimers = new Map<string, ReturnType<typeof setTimeout>>();
  /** P79: cameras with a cloud-vision check in flight. */
  const visionInFlight = new Set<string>();
  const cloudWaiting: (() => Promise<void>)[] = [];

  const record = (d: Decision) => stats.record(d);
  const base = (c: { sourceId: string; sourceName: string; room: string; at: number }) => ({
    at: c.at,
    sourceId: c.sourceId,
    sourceName: c.sourceName,
    room: c.room,
  });

  const mode = (): Mode => (avail === "available" ? "running" : consentStore.get() ? "cloud-vision" : "paused");
  const updateState = () => stats.setState(stopped ? "stopped" : !started ? "starting" : mode());

  /** Tell listeners an event is confirmed; once per event id, whichever path gets there first. */
  function emitConfirmed(eventId: string, rule: Rule, source: Source, alertText?: string): void {
    if (fired.has(eventId)) return;
    fired.add(eventId);
    const e: ConfirmedEvent = { eventId, rule, source, at: now(), ...(alertText ? { alertText } : {}) };
    for (const cb of [...confirmedSubs]) {
      try {
        cb(e);
      } catch (err) {
        record({ at: e.at, where: "cloud", kind: "confirm", sourceId: source.id, sourceName: source.name, room: source.room, ruleIds: [rule.id], outcome: "error", latencyMs: null, reason: `onConfirmed: ${message(err)}`, framesSent: 0 });
      }
    }
  }

  queue.onDrop = (item: QueueItem<Payload>, why) => {
    const vision = item.payload.mode === "cloud-vision";
    record({
      ...base(item.payload.c),
      where: vision ? "cloud" : "device",
      kind: vision ? "vision" : "frame-check",
      ruleIds: [],
      outcome: "dropped",
      latencyMs: null,
      reason: why,
      framesSent: 0,
    });
    stats.setQueueDepth(queue.size());
  };

  // ---- cloud pool -------------------------------------------------------
  function runCloud(task: () => Promise<void>): void {
    cloudWaiting.push(task);
    pumpCloud();
  }
  function pumpCloud(): void {
    while (cloudRunning < CLOUD_CONCURRENCY && cloudWaiting.length > 0) {
      const task = cloudWaiting.shift()!;
      cloudRunning++;
      void task().finally(() => {
        cloudRunning--;
        pumpCloud();
      });
    }
  }

  // ---- audio --------------------------------------------------------------
  const audio = new AudioCoordinator({
    classify: (input) => verifier.classifyAudio(input),
    tryCall: (at) => caps.tryCall(at),
    callsUsed: (at) => caps.counts(at).calls,
    stop: (at) => cloudStop(caps, at),
    cooldown,
    now,
    setTimer: (fn, ms) => setTimer(fn, ms),
    write: async (w, source) => {
      const id = await repos.createEvent({
        ...eventBase(w.rule, source, null),
        device: null,
        cloud: toCloudVerdict(w.result),
        status: "confirmed",
        alertText: w.result.alertText || `${inRoom(w.rule.name, source.room)}.`,
      });
      snap(id, w.rule, source, w.frame);
      clip(id, w.rule, source, holdClip(w.rule, source));
      emitConfirmed(id, w.rule, source, w.result.alertText || `${inRoom(w.rule.name, source.room)}.`);
    },
    log: record,
    addTokens: (n) => stats.addTokens(n),
    blobToBase64: toB64,
  });

  /**
   * The alert snapshot (P24): fire-and-forget after the event exists, so the alert never
   * waits on Storage. Only push or escalate rules; a failure is logged, never retried.
   */
  function snap(eventId: string, rule: Rule, source: Source, blob: Blob | null): void {
    const upload = deps.uploadSnapshot;
    if (!upload || !blob || !shouldUploadSnapshot(rule.actions)) return;
    const d = { at: now(), where: "cloud" as const, kind: "snapshot" as const, sourceId: source.id, sourceName: source.name, room: source.room, ruleIds: [rule.id], latencyMs: null };
    upload(eventId, rule.actions, blob).then(
      (path) => {
        if (path !== null) record({ ...d, outcome: "confirmed", framesSent: 1 });
      },
      (err) => record({ ...d, outcome: "error", reason: `snapshot: ${message(err)}`, framesSent: 0 }),
    );
  }

  /** Is an enabled audio rule on the source going to escalate? Then record from the sound. */
  function audioEscalatesOn(source: Source): boolean {
    return rulesForSource(rules, source).some((r) => r.enabled && r.modality === "audio" && shouldUploadClip(r.actions));
  }

  function startClip(source: LiveSource, at: number): void {
    try {
      deps.clips?.start(source, at);
    } catch {
      // A recorder problem must never cost the alert.
    }
  }

  /**
   * Takes the source's recording for this event as it is written, so a slow cloud check
   * cannot outlast it. Holding uploads nothing; null when the rule does not escalate.
   */
  function holdClip(rule: Rule, source: Source): HeldClip {
    const { clips, uploadClip } = deps;
    if (!clips || !uploadClip || !shouldUploadClip(rule.actions)) return null;
    return clips.claim(source.id).catch(() => null);
  }

  /**
   * The escalation clip (P26): uploads a held recording only once the event is confirmed
   * (or failed open), never for dismissed ones. Fire-and-forget; a failure is logged, never retried.
   */
  function clip(eventId: string, rule: Rule, source: Source, held: HeldClip): void {
    const upload = deps.uploadClip;
    if (!held || !upload) return;
    const d = { at: now(), where: "cloud" as const, kind: "clip" as const, sourceId: source.id, sourceName: source.name, room: source.room, ruleIds: [rule.id], latencyMs: null, framesSent: 0 };
    held
      .then((blob) => {
        if (blob) return upload(eventId, rule.actions, blob);
        record({ ...d, outcome: "skipped", reason: "clip: no recording" });
        return null;
      })
      .then(
        (path) => {
          if (path !== null) record({ ...d, outcome: "confirmed" });
        },
        (err) => record({ ...d, outcome: "error", reason: `clip: ${message(err)}` }),
      );
  }

  function eventBase(rule: Rule, source: Source, unattended: boolean | null) {
    return {
      ruleId: rule.id,
      ruleName: rule.name,
      ruleKind: rule.kind,
      severity: rule.severity,
      modality: rule.modality,
      sourceId: source.id,
      sourceName: source.name,
      room: source.room,
      actions: rule.actions,
      unattended,
      snapshotPath: null,
      clipPath: null,
    };
  }

  // ---- visual -------------------------------------------------------------
  const anyVisual = () => rules.some((r) => r.enabled && r.modality === "visual");

  /** Fire and other unattended-gated rules depend on room presence, so cameras in a room they cover still answer personPresent. */
  function presenceNeeded(source: Source): boolean {
    const room = roomKey(source.room);
    const inRoom = [...attached.values()].map((x) => x.a.source).filter((s) => roomKey(s.room) === room);
    return rules.some(
      (r) => r.enabled && (isFire(r) || (r.kind === "builtin" && r.condition === "unattended")) && inRoom.some((s) => r.sources === "all" || r.sources.includes(s.id)),
    );
  }

  function onCandidate(a: Attached, c: FrameCandidate): void {
    if (!stopped) newest.set(a.source.id, { jpeg: c.jpeg, at: c.at });
    if (stopped || !anyVisual()) return;
    const m = mode();
    const vision = m === "cloud-vision";
    if (m === "paused") {
      record({ ...base(c), where: "device", kind: "frame-check", ruleIds: [], outcome: "paused", latencyMs: null, framesSent: 0 });
      return;
    }
    if (vision && !caps.tryVisionFrame(a.source.id, c.at)) {
      const stop = caps.visionStop(c.at, a.source.id); // P125: a demo guest's budgets are per camera
      record({ ...base(c), where: "cloud", kind: "vision", ruleIds: [], outcome: "capped", latencyMs: null, framesSent: 0, ...(stop ? { reason: STOP_REASON[stop] } : {}) });
      return;
    }
    queue.push({ sourceId: a.source.id, reason: c.reason, at: c.at, payload: { a, c, mode: m, recent: c.recentFrames() } });
    stats.setQueueDepth(queue.size());
    pump();
  }

  function pump(): void {
    if (stopped) return;
    if (mode() === "cloud-vision") return pumpVision();
    if (busy) return;
    if (sceneWaiting) {
      // P85 fair turn: the waiting scene goes after the check that just ended; queued frames go after it.
      const w = sceneWaiting;
      sceneWaiting = null;
      busy = true;
      w.go(true);
      return;
    }
    const item = queue.next();
    stats.setQueueDepth(queue.size());
    if (!item) return;
    busy = true;
    void check(item.payload).finally(() => {
      busy = false;
      pump();
    });
  }

  /** P79: cloud vision has its own lane, so a busy camera cannot hold the others back behind one slot. */
  function pumpVision(): void {
    while (visionInFlight.size < VISION_CONCURRENCY) {
      const item = queue.next((id) => visionInFlight.has(id));
      stats.setQueueDepth(queue.size());
      if (!item) return;
      const id = item.sourceId;
      visionInFlight.add(id);
      void check(item.payload).finally(() => {
        visionInFlight.delete(id);
        pump();
      });
    }
  }

  function withDeadline<T>(p: Promise<T>, ms: number): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const t = new Promise<never>((_, reject) => {
      timer = setTimer(() => reject(new TimeoutError(ms)), ms);
    });
    return Promise.race([p, t]).finally(() => clearTimer(timer));
  }

  /** P85: the next camera (round robin) with a fresh pipeline frame. */
  function pickNewest(fresh: (id: string) => Blob | null): { a: Attached; jpeg: Blob } | null {
    const ids = [...attached.keys()];
    for (let i = 0; i < ids.length; i++) {
      const id = ids[(sceneTurn + i) % ids.length];
      const jpeg = fresh(id);
      if (jpeg) {
        sceneTurn = (sceneTurn + i + 1) % ids.length;
        return { a: attached.get(id)!.a, jpeg };
      }
    }
    return null;
  }

  /** P85: the next video camera (round robin), with a frame grabbed now; its newest pipeline frame if the grab fails. */
  async function grabbed(fresh: (id: string) => Blob | null): Promise<{ a: Attached; jpeg: Blob } | null> {
    const cams = [...attached.values()].map((x) => x.a).filter((a) => a.source.modalities.includes("video"));
    if (cams.length === 0) return null;
    const a = cams[sceneTurn % cams.length];
    sceneTurn = (sceneTurn + 1) % cams.length;
    try {
      // Only grab a live camera: grabbing calls start(), which would reopen an ended one behind its pipeline's back.
      if (a.source.status() !== "live") throw new Error("not live");
      return { a, jpeg: await withDeadline(deps.grab!(a.source), SCENE_GRAB_MS) };
    } catch {
      const jpeg = fresh(a.source.id);
      return jpeg ? { a, jpeg } : null;
    }
  }

  /**
   * P85 fair turn (owner, 2026-11-29): the Nano slot now if it is free; otherwise the scene waits and
   * `pump()` gives it the slot after the running check, before queued frames. False after SCENE_WAIT_MS or on stop.
   */
  function takeSlot(): Promise<boolean> {
    if (!busy) {
      busy = true;
      return Promise.resolve(true);
    }
    return new Promise((resolve) => {
      const w = {
        go: (ok: boolean) => {
          clearTimer(timer);
          resolve(ok);
        },
      };
      const timer = setTimer(() => {
        if (sceneWaiting !== w) return;
        sceneWaiting = null;
        resolve(false);
      }, SCENE_WAIT_MS);
      sceneWaiting = w;
    });
  }

  /** P85: one describeScene at a time; a safety frame waits at most this one Nano call. */
  async function describeScene(): Promise<{ sourceId: string; sourceName: string; scene: string } | null> {
    const run = deps.scene;
    const ok = () => !stopped && mode() === "running";
    // sceneRunning outlives the deadline: a timed-out Nano call is not cancelled, so no new one starts on top of it.
    if (!run || !ok() || sceneRunning) return null;
    sceneRunning = true;
    let handedOff = false;
    try {
      const fresh = (id: string) => {
        const f = newest.get(id);
        return f && now() - f.at <= SCENE_FRESH_MS ? f.jpeg : null;
      };
      // The grab happens before the scene takes its turn, so it never holds the slot.
      const pick = deps.grab ? await grabbed(fresh) : pickNewest(fresh);
      if (!pick || !ok()) return null;
      const { a, jpeg } = pick;
      const out = (scene: string) => ({ sourceId: a.source.id, sourceName: a.source.name, scene });
      const cached = scenes.get(a.source.id);
      if (cached && cached.jpeg === jpeg) return out(cached.scene);
      if (!(await takeSlot())) return null;
      try {
        if (!ok()) return null;
        const call = run({ prompt: SCENE_PROMPT, jpeg, timeoutMs: SCENE_TIMEOUT_MS });
        handedOff = true;
        void call.then(
          () => (sceneRunning = false),
          () => (sceneRunning = false),
        );
        const res = await withDeadline(call, SCENE_TIMEOUT_MS);
        const scene = parseScene(res.text);
        if (!scene || !attached.has(a.source.id)) return null;
        scenes.set(a.source.id, { jpeg, scene });
        return out(scene);
      } catch {
        return null;
      } finally {
        busy = false;
        pump();
      }
    } finally {
      if (!handedOff) sceneRunning = false;
    }
  }

  async function check(payload: Payload): Promise<void> {
    const { a, c, mode: itemMode, recent } = payload;
    if (itemMode !== mode()) {
      queue.onDrop({ sourceId: a.source.id, reason: c.reason, at: c.at, payload }, "cleared");
      return;
    }
    const source = toSource(a.source);
    const vision = itemMode === "cloud-vision";
    const where = vision ? "cloud" : "device";
    const kind = vision ? "vision" : "frame-check";
    const failOutcome: Outcome = vision ? "undecided" : "failed";
    const visual = rulesForSource(rules, source).filter((r) => r.modality === "visual");
    const questions = buildQuestions(visual);
    if (questions.length === 0 && !presenceNeeded(source)) return;
    const ruleIds = questions.flatMap((q) => q.ruleIds);
    const framesSent = vision ? 1 : 0;
    // P72: boxes ride on the cloud-vision call only; Nano's prompt never changes.
    const wantBoxes = vision && boxSources.has(source.id);

    const t0 = now();
    let text: string;
    try {
      const args = { prompt: buildDevicePrompt(questions, { boxes: wantBoxes }), jpeg: c.jpeg, timeoutMs: DEVICE_TIMEOUT_MS, questions: questions.length };
      const res = await withDeadline(vision ? deps.cloudVision(wantBoxes ? { ...args, boxes: true } : args) : deps.device(args), DEVICE_TIMEOUT_MS);
      text = res.text;
      if (res.tokens) stats.addTokens(res.tokens);
    } catch (err) {
      record({ ...base(c), where, kind, ruleIds, outcome: failOutcome, latencyMs: now() - t0, reason: message(err), framesSent });
      return;
    }
    if (stopped) return;
    // P79: vision checks run beside a mode change; an answer from the old mode decides nothing.
    if (itemMode !== mode()) {
      queue.onDrop({ sourceId: a.source.id, reason: c.reason, at: c.at, payload }, "cleared");
      return;
    }
    const latencyMs = now() - t0;
    const parsed = parseDeviceReply(text, questions, { boxes: wantBoxes });
    if (!parsed.ok) {
      record({ ...base(c), where, kind, ruleIds, outcome: failOutcome, latencyMs, reason: parsed.message, framesSent });
      return;
    }
    const matched = [...parsed.value.answers.values()].some(isDeviceMatch);
    // A skipped question is never a "no": without any match the check counts as failed.
    const unanswered = parsed.unanswered.length > 0 ? `unanswered: ${parsed.unanswered.map((q) => `q${q}`).join(", ")}` : undefined;
    const outcome: Outcome = matched ? "match" : unanswered ? failOutcome : "no-match";
    // Decide first, so the check's record names the rule the router chose (P23).
    const out = decider.decide({ source, rules, questions, parsed: parsed.value, at: c.at, latencyMs, settings });
    const heldRuleIds = [...new Set(out.skipped.filter((s) => s.outcome === "cooldown").flatMap((s) => s.ruleIds))];
    const decidedRuleIds = [...new Set([...out.candidates.map((x) => x.rule.id), ...heldRuleIds])];
    // P76: a source detached (or switched off) while the call ran keeps no boxes.
    const boxes = wantBoxes && boxSources.has(source.id) ? { boxes: parsed.value.boxes ?? [], boxesAt: c.at } : {};
    record({ ...base(c), where, kind, ruleIds, decidedRuleIds, ...(heldRuleIds.length > 0 ? { heldRuleIds } : {}), outcome, latencyMs, framesSent, ...(unanswered ? { reason: unanswered } : {}), ...boxes });
    lastFrames.set(source.id, { personPresent: parsed.value.personPresent, answers: [...parsed.value.answers.values()], at: c.at });

    savePresence();
    scheduleStillCheck(a, source, c.at, vision);
    if (out.anyMatch) {
      a.pipeline.boost();
      // P79: a camera whose every matched question is held by its cooldown (an event already open)
      // earns no queue priority; a match that wrote an event or is building (a fall's still run) does.
      const held = new Set(heldRuleIds);
      const live = questions.some((q) => isDeviceMatch(parsed.value.answers.get(q.q)) && !q.ruleIds.some((id) => held.has(id)));
      if (out.candidates.length > 0 || live) queue.markMatch(source.id, now());
      else queue.forgetMatch(source.id);
    }
    for (const s of out.skipped)
      record({ ...base(c), where, kind, ruleIds: s.ruleIds, outcome: s.outcome, latencyMs: null, framesSent: 0 });
    // Record from the on-device match, not every trigger: idle heartbeats must not encode video.
    if (out.candidates.some((x) => shouldUploadClip(x.rule.actions))) startClip(a.source, now());
    // P74: a vision event keeps its own question's rule boxes plus every person box.
    const boxesFor = (ruleId: string): Box[] | undefined => {
      if (!wantBoxes) return undefined;
      const ids = questions.find((q) => q.ruleIds.includes(ruleId))?.ruleIds ?? [ruleId];
      return (parsed.value.boxes ?? []).filter((b) => b.kind === "person" || (b.ruleId !== undefined && ids.includes(b.ruleId)));
    };
    for (const cand of out.candidates) void write(cand, source, c, recent, vision, boxesFor(cand.rule.id));
  }

  function clearStillTimer(id: string): void {
    const t = stillTimers.get(id);
    if (t !== undefined) clearTimer(t);
    stillTimers.delete(id);
  }

  /**
   * P79: while a still run is open, ask the camera for a frame when stillForSec is up instead of
   * waiting for the next heartbeat (20-30 s later), so a fall fires inside a short hold. In cloud
   * vision it also waits out the camera's spacing, so the frame is never refused.
   */
  function scheduleStillCheck(a: Attached, source: Source, at: number, vision: boolean): void {
    clearStillTimer(source.id);
    const start = stillness.runStart(source.id);
    let stillSec: number | undefined;
    for (const r of rulesForSource(rules, source))
      if (r.enabled && r.modality === "visual" && r.kind === "builtin" && r.stillForSec !== undefined) stillSec = r.stillForSec;
    if (stillSec === undefined || start === undefined || stillness.isStill(source.id, at, stillSec)) return;
    const spacing = vision ? (caps.lastVisionAt(source.id) ?? 0) + VISION_INTERVAL_MS : 0;
    const due = Math.max(start + stillSec * 1000, spacing);
    const timer = setTimer(() => {
      stillTimers.delete(source.id);
      if (stopped || attached.get(source.id)?.a !== a) return;
      void a.pipeline.forceHeartbeat?.().catch(() => {});
    }, Math.max(0, due - now()));
    stillTimers.set(source.id, timer);
  }

  function savePresence(): void {
    const dirty = presence.dirtyRooms(now());
    if (dirty.length === 0) return;
    const at = now();
    presence.markSaved(
      dirty.map((d) => d.room),
      at,
    );
    repos.savePresence(dirty).catch((err) =>
      record({ at, where: "device", kind: "frame-check", sourceName: "", room: dirty.map((d) => d.room).join(", "), ruleIds: [], outcome: "error", latencyMs: null, reason: `presence: ${message(err)}`, framesSent: 0 }),
    );
  }

  async function write(cand: VisualCandidate, source: Source, c: FrameCandidate, recent: Blob[], vision: boolean, visionBoxes?: Box[]): Promise<void> {
    const { rule, device, unattended, localText } = cand;
    const logErr = (err: unknown) =>
      record({ ...base(c), where: "cloud", kind: "confirm", ruleIds: [rule.id], outcome: "error", latencyMs: null, reason: message(err), framesSent: 0 });
    const ev = eventBase(rule, source, unattended);
    const held = holdClip(rule, source);
    try {
      if (vision) {
        const { personPresent: _p, ...verdict } = device;
        const encoded = encodeBoxes(visionBoxes);
        const cloud = encoded ? { ...verdict, boxes: encoded } : verdict;
        const id = await repos.createEvent({ ...ev, device: null, cloud, status: "confirmed", alertText: localText });
        snap(id, rule, source, c.jpeg);
        clip(id, rule, source, held);
        emitConfirmed(id, rule, source, localText);
        return;
      }
      if (!rule.confirmInCloud) {
        const id = await repos.createEvent({ ...ev, device, cloud: null, status: "confirmed", alertText: localText });
        snap(id, rule, source, c.jpeg);
        clip(id, rule, source, held);
        emitConfirmed(id, rule, source, localText);
        return;
      }
      const id = await repos.createEvent({ ...ev, device, cloud: null, status: "pending", alertText: localText });
      snap(id, rule, source, c.jpeg);
      // No event stays pending: if confirming throws, fall back to the device outcome.
      runCloud(() =>
        confirm(id, cand, source, c, recent, held).catch(async (err) => {
          logErr(err);
          await repos.failOpenEvent(id, localText).then(() => {
            clip(id, rule, source, held);
            emitConfirmed(id, rule, source, localText);
          }, logErr);
        }),
      );
    } catch (err) {
      logErr(err);
    }
  }

  async function confirm(id: string, cand: VisualCandidate, source: Source, c: FrameCandidate, recent: Blob[], held: HeldClip): Promise<void> {
    const { rule, device, unattended, localText } = cand;
    const d = { ...base(c), where: "cloud" as const, kind: "confirm" as const, ruleIds: [rule.id] };
    if (!caps.tryCall(now())) {
      const stop = cloudStop(caps, now()) ?? "limit";
      record({ ...d, outcome: "undecided", latencyMs: null, reason: STOP_REASON[stop], framesSent: 0 });
      await repos.failOpenEvent(id, localText, stop);
      clip(id, rule, source, held);
      emitConfirmed(id, rule, source, localText);
      return;
    }
    // Send (and count as leaving the home) only the frames the cloud check uses.
    const frames = (await framesFromBlobs(recent.length > 0 ? recent : [c.jpeg], c.at)).slice(-cloudFramesFor(rule.id));
    const input = { rule, frames, device, room: source.room, sourceName: source.name, unattended };
    // P72: a box-enabled tile asks the same call for boxes on its last frame (no extra call).
    const wantBoxes = boxSources.has(source.id);
    const r = wantBoxes ? await verifier.verifyVisual(input, { boxes: true }) : await verifier.verifyVisual(input);
    if (r.usage) stats.addTokens(r.usage.inputTokens + r.usage.outputTokens);
    const outcome = decide(r);
    // The hub's table shows only "Cloud couldn't decide"; the console keeps why (hosted fail-open diagnosis, P87).
    if (!r.ok) console.warn("[cloud-confirm] failed", rule.id, r.reason, r.message, `${r.latencyMs} ms`, `${frames.length} frames`);
    // P76: the tile's latest boxes only while the source is still attached with boxes on.
    const boxes = wantBoxes && r.ok && boxSources.has(source.id) ? { boxes: r.boxes ?? [], boxesAt: Math.max(...frames.map((f) => f.atMs)) } : {};
    record({ ...d, outcome, latencyMs: r.latencyMs, framesSent: frames.length, ...(r.ok ? {} : { reason: r.reason }), ...boxes });
    if (!r.ok || outcome === "undecided") {
      await repos.failOpenEvent(id, localText);
      clip(id, rule, source, held);
      emitConfirmed(id, rule, source, localText);
      return;
    }
    // P74: the boxes travel with the verdict write that already happens (box-enabled tiles only).
    const encoded = wantBoxes ? encodeBoxes(r.boxes) : undefined;
    const verdict = encoded ? { ...toCloudVerdict(r), boxes: encoded } : toCloudVerdict(r);
    if (outcome === "confirmed") {
      await repos.recordCloudVerdict(id, verdict, "confirmed", r.alertText || localText);
      clip(id, rule, source, held);
      emitConfirmed(id, rule, source, r.alertText || localText);
    } else await repos.recordCloudVerdict(id, verdict, "dismissed");
  }

  // ---- availability -------------------------------------------------------
  function setAvail(a: NanoAvailability): void {
    const before = mode();
    const changed = a !== avail;
    avail = a;
    if (a === "available" && consentStore.get()) consentStore.clear();
    if (mode() !== before) queue.clear();
    updateState();
    if (changed) for (const cb of [...availSubs]) cb(a);
  }

  async function poll(): Promise<void> {
    let a: NanoAvailability;
    try {
      a = await deps.availability();
    } catch {
      a = "unavailable";
    }
    if (stopped) return;
    setAvail(a);
    if (a !== "available") pollTimer = setTimer(() => void poll(), AVAILABILITY_POLL_MS);
  }

  return {
    stats,
    async start() {
      try {
        presence.restore(await repos.loadPresence());
      } catch (err) {
        record({ at: now(), where: "device", kind: "frame-check", sourceName: "", room: "", ruleIds: [], outcome: "error", latencyMs: null, reason: `presence: ${message(err)}`, framesSent: 0 });
      }
      started = true;
      await poll();
      updateState();
    },
    stop() {
      stopped = true;
      if (pollTimer !== undefined) clearTimer(pollTimer);
      deps.clips?.stop();
      for (const { offs } of attached.values()) offs.forEach((o) => o());
      attached.clear();
      for (const id of [...stillTimers.keys()]) clearStillTimer(id);
      queue.clear();
      sceneWaiting?.go(false);
      sceneWaiting = null;
      updateState();
    },
    attach(a) {
      const id = a.source.id;
      attached.get(id)?.offs.forEach((o) => o());
      const offs = [
        a.pipeline.on("frame-candidate", (c) => onCandidate(a, c)),
        a.pipeline.on("audio-event", (e) => {
          if (stopped) return;
          const until = muteUntil.get(id);
          if (until !== undefined && now() < until) {
            record({ at: e.at, where: "cloud", kind: "audio", sourceId: id, sourceName: a.source.name, room: a.source.room, ruleIds: [], outcome: "skipped", latencyMs: null, reason: "own sound playing", framesSent: 0 });
            return;
          }
          const source = toSource(a.source);
          // P77: a heartbeat comes every 10 min with no sound event; it never records the camera.
          if (deps.clips && e.reason !== "heartbeat" && a.source.modalities.includes("video") && audioEscalatesOn(source)) startClip(a.source, e.at);
          audio.handle(source, rules, e);
        }),
      ];
      attached.set(id, { a, offs });
      return () => {
        offs.forEach((o) => o());
        if (attached.get(id)?.offs === offs) {
          attached.delete(id);
          clearStillTimer(id);
          newest.delete(id);
          scenes.delete(id);
          boxSources.delete(id);
          stats.forgetBoxes(id);
        }
      };
    },
    setRules(r) {
      rules = r;
    },
    setSettings(s) {
      settings = s;
    },
    availability: () => avail,
    async refreshAvailability() {
      if (pollTimer !== undefined) clearTimer(pollTimer);
      pollTimer = undefined;
      await poll();
    },
    onAvailability(cb) {
      availSubs.add(cb);
      return () => availSubs.delete(cb);
    },
    consent: {
      get: () => consentStore.get(),
      give() {
        const before = mode();
        consentStore.give(now());
        if (mode() !== before) queue.clear();
        updateState();
      },
      revoke() {
        const before = mode();
        consentStore.clear();
        if (mode() !== before) queue.clear();
        updateState();
      },
    },
    onConfirmed(cb) {
      confirmedSubs.add(cb);
      return () => confirmedSubs.delete(cb);
    },
    muteAudio(sourceIds, untilMs) {
      for (const id of sourceIds) muteUntil.set(id, untilMs);
    },
    setBoxes(sourceId, on) {
      if (on) boxSources.add(sourceId);
      else boxSources.delete(sourceId);
    },
    lastFrame: (id) => lastFrames.get(id) ?? null,
    describeScene,
  };
}
