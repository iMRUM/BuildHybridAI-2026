// What the hub says about the home as a whole (critique 2026-11-28): which events still stand,
// which tile is in alarm, and the status strip's one sentence. Pure, so every case is a test.
import { inRoom } from "../../rules/inRoom";
import type { EventDoc, Severity } from "../../rules/model";
import type { HubRouterSnapshot } from "./routerPort";
import { ALERT_WINDOW_MS, isAlarm, isCheckingAlarm, isOpenAlert } from "./verdict";
import { atTime } from "./format";

// A warning stops colouring its tile after ALERT_WINDOW_MS; a critical alarm never does until it is answered.
export { ALERT_WINDOW_MS, CHECK_STALE_MS } from "./verdict";

const ATTENDED_FIRE = "fire-attended";
const UNATTENDED_FIRE = "unattended-fire";
const createdMs = (e: EventDoc) => e.createdAt?.toMillis() ?? Number.POSITIVE_INFINITY;
const roomKey = (room: string) => room.trim().toLowerCase();

/**
 * One fire, one alarm: a "Fire or smoke (people present)" is taken over by a later
 * "Unattended fire" in the same room (the router's fire latch is per room, P25). Returns the
 * superseded event ids, each with the event that took it over.
 */
export function supersededFires(events: EventDoc[]): Map<string, EventDoc> {
  const out = new Map<string, EventDoc>();
  for (const e of events) {
    if (e.ruleId !== ATTENDED_FIRE || e.status === "dismissed") continue;
    const later = events.find(
      (u) => u.ruleId === UNATTENDED_FIRE && u.status !== "dismissed" && roomKey(u.room) === roomKey(e.room) && createdMs(u) >= createdMs(e),
    );
    if (later) out.set(e.id, later);
  }
  return out;
}

/** The open critical alarm on a source (newest first), or null. P110: never one still pending the cloud, unless (with `now`) it is stuck past CHECK_STALE_MS. */
export function alarmFor(sourceId: string, events: EventDoc[], now?: number): EventDoc | null {
  return events.find((x) => x.sourceId === sourceId && isAlarm(x, now)) ?? null;
}

/**
 * The colour of a tile: critical while its alarm is unanswered, however long ago it started; a warning
 * while a critical event is still pending the cloud (P110);
 * a warning only while its event is the source's newest and less than ALERT_WINDOW_MS old.
 */
export function tileAlert(sourceId: string, events: EventDoc[], now: number): Severity | null {
  if (alarmFor(sourceId, events, now)) return "critical";
  // P110: a critical still pending the cloud has alerted nobody yet: amber, like the card's "Checking".
  if (events.some((x) => x.sourceId === sourceId && isCheckingAlarm(x, now))) return "warning";
  const e = events.find((x) => x.sourceId === sourceId);
  if (!e || !isOpenAlert(e)) return null;
  const at = e.createdAt ? e.createdAt.toMillis() : now;
  return now - at <= ALERT_WINDOW_MS ? e.severity : null;
}

/** "Kitchen", "Kitchen and Hall", "Kitchen, Hall and Nursery", "Kitchen, Hall and 2 more rooms". */
export function roomList(rooms: string[]): string {
  const seen = new Map<string, string>();
  for (const r of rooms) if (r.trim() && !seen.has(roomKey(r))) seen.set(roomKey(r), r.trim());
  const list = [...seen.values()];
  if (list.length <= 1) return list[0] ?? "";
  if (list.length <= 3) return `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`;
  return `${list.slice(0, 2).join(", ")} and ${list.length - 2} more rooms`;
}

export type StatusTone = "alarm" | "warn" | "quiet" | "idle";
export type HubStatus = { tone: StatusTone; headline: string; detail: string };

type SourceLike = { source: { id: string; room: string; modalities: readonly string[] }; status: string };

/** What is watching, in one line: "Watching Kitchen, checked on this laptop. Listening in Nursery, checked in the cloud." */
export function watchingLine(sources: SourceLike[], vision: "laptop" | "cloud" | "paused"): string {
  const live = sources.filter((v) => v.status === "live");
  if (sources.length > 0 && live.length === 0) return "Waiting for the cameras to connect.";
  const seeing = live.filter((v) => v.source.modalities.includes("video")).map((v) => v.source.room);
  const hearing = live.filter((v) => !v.source.modalities.includes("video")).map((v) => v.source.room);
  const parts: string[] = [];
  if (seeing.length && vision !== "paused")
    parts.push(`Watching ${roomList(seeing)}, checked ${vision === "laptop" ? "on this laptop" : "in the cloud"}.`);
  if (hearing.length) parts.push(`Listening in ${roomList(hearing)}, checked in the cloud.`);
  return parts.join(" ");
}

/**
 * The status strip's sentence. Order: an unanswered alarm, a critical event still pending the cloud
 * (P110), then whether the hub runs at all,
 * then an empty home, a recent warning, paused cameras, and finally "All quiet".
 */
export function hubStatus(args: {
  snap: Pick<HubRouterSnapshot, "state" | "model" | "error">;
  sources: SourceLike[];
  /** Visible events (superseded ones removed), newest first. */
  events: EventDoc[];
  now: number;
}): HubStatus {
  const { snap, sources, events, now } = args;
  const at = (e: EventDoc) => atTime(e.createdAt ? e.createdAt.toMillis() : null, now);
  const onTile = (e: EventDoc) => sources.some((v) => v.source.id === e.sourceId);

  const alarms = events.filter((e) => isAlarm(e, now));
  if (alarms.length > 0) {
    const e = alarms[0]!;
    const more = alarms.length > 1 ? ` and ${alarms.length - 1} more ${alarms.length === 2 ? "alarm" : "alarms"}` : "";
    const answer = onTile(e) ? `Answer it on the ${e.room} tile, or on a phone.` : "Answer it on a phone.";
    return { tone: "alarm", headline: `${inRoom(e.ruleName, e.room)}${more}.`, detail: `Started ${at(e)}. ${answer}` };
  }

  // P110: a critical event the cloud is still checking has reached no phone yet, so nothing to answer.
  const checking = events.find((e) => isCheckingAlarm(e, now));
  if (checking)
    return { tone: "warn", headline: `${inRoom(checking.ruleName, checking.room)}?`, detail: `Started ${at(checking)}. Checking in the cloud before alerting your phones.` };

  if (snap.state === "off" && snap.error) return { tone: "warn", headline: "The hub didn't start.", detail: "Reload the page to try again." };
  if (snap.state === "starting") return { tone: "idle", headline: "Starting the hub…", detail: "Checking what this laptop can run." };
  if (snap.state === "locked")
    return { tone: "warn", headline: "This hub is already running in another tab.", detail: "Close that tab, then reload this one to watch from here." };

  if (sources.length === 0)
    return {
      tone: "idle",
      headline: "Nothing is being watched yet.",
      detail: "Add a camera and Hearthguard looks at it for you, then tells your phone when something is wrong.",
    };

  const cloudVision = snap.state === "cloud-vision";
  const vision = snap.model.state === "available" ? "laptop" : cloudVision ? "cloud" : "paused";
  const watching = watchingLine(sources, vision);

  const warning = events.find(
    (e) => e.severity === "warning" && isOpenAlert(e) && now - (e.createdAt?.toMillis() ?? now) <= ALERT_WINDOW_MS,
  );
  if (warning) return { tone: "warn", headline: `${inRoom(warning.ruleName, warning.room)}.`, detail: `${cap(at(warning))}. ${watching}`.trim() };

  const hasVideo = sources.some((v) => v.source.modalities.includes("video"));
  if (vision === "paused" && hasVideo) {
    const why =
      snap.model.state === "downloading"
        ? "Gemini Nano, the AI that checks cameras on this laptop, is still downloading."
        : "This Chrome can't run Gemini Nano, the AI that checks cameras on this laptop, so nothing is looking at them.";
    return { tone: "warn", headline: "Cameras are paused.", detail: `${why} ${watching}`.trim() };
  }

  return { tone: "quiet", headline: "All quiet at home.", detail: watching };
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
