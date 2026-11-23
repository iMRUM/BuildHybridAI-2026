import {
  addDoc,
  collection,
  doc,
  getDocs,
  limit as limitTo,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  Timestamp,
  updateDoc,
  where,
  type Firestore,
  type Unsubscribe,
} from "firebase/firestore";
import { MAX_CHECKIN_TRANSCRIPT, type AckKind, type CheckinResult, type CloudSkipped, type CloudVerdict, type DeviceVerdict, type EventDoc, type EventInput, type StoredBox } from "./model";

const eventsCol = (db: Firestore, hid: string) => collection(db, `households/${hid}/events`);
const eventRef = (db: Firestore, hid: string, id: string) => doc(db, `households/${hid}/events/${id}`);

// Limits the Firestore rules enforce. Model output is bounded to them before writing,
// so an over-long note or a confidence of 90 never loses a safety alert.
const MAX_TEXT = 500;
const MAX_LATENCY_MS = 600_000;

export function boundText(s: string, max: number): string {
  return s.length > max ? s.slice(0, max) : s;
}

const clamp = (v: number, lo: number, hi: number) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : lo);

// P74: the same limits as the P72 parser and the rules' cloud.boxes check.
const MAX_BOXES = 8;
const MAX_BOX_LABEL = 24;
const BOX_KINDS = ["rule", "person"] as const;

type LooseBox = { label: string; box: readonly number[]; kind: string };

function boundBox(b: LooseBox): StoredBox | null {
  const label = typeof b.label === "string" ? b.label.trim().slice(0, MAX_BOX_LABEL) : "";
  if (!label || !(BOX_KINDS as readonly string[]).includes(b.kind)) return null;
  if (!Array.isArray(b.box) || b.box.length !== 4 || !b.box.every((n) => typeof n === "number" && Number.isFinite(n))) return null;
  const [y0, x0, y1, x1] = b.box.map((n) => Math.min(1000, Math.max(0, Math.round(n))));
  if (y0 >= y1 || x0 >= x1) return null;
  return { label, box: [y0, x0, y1, x1], kind: b.kind as StoredBox["kind"] };
}

/** Bounded boxes for the event doc (no ruleId); undefined when none are left. */
export function boundBoxes(boxes: readonly LooseBox[] | undefined): StoredBox[] | undefined {
  if (!boxes) return undefined;
  const out = boxes
    .map(boundBox)
    .filter((b): b is StoredBox => b !== null)
    .slice(0, MAX_BOXES);
  return out.length > 0 ? out : undefined;
}

export function boundCloudVerdict(v: CloudVerdict | null): CloudVerdict | null {
  if (!v) return null;
  const boxes = boundBoxes(v.boxes);
  return {
    match: v.match,
    confidence: clamp(v.confidence, 0, 1),
    note: boundText(v.note, MAX_TEXT),
    latencyMs: clamp(v.latencyMs, 0, MAX_LATENCY_MS),
    ...(boxes ? { boxes } : {}),
  };
}

export function boundDeviceVerdict(v: DeviceVerdict | null): DeviceVerdict | null {
  if (!v) return null;
  const { personPresent, ...rest } = v;
  const { boxes: _b, ...verdict } = boundCloudVerdict(rest) as CloudVerdict;
  return { ...verdict, personPresent };
}

/** The hub (a primary) records an event. Push and escalation fields start empty. */
export async function createEvent(db: Firestore, hid: string, input: EventInput): Promise<string> {
  const ref = await addDoc(eventsCol(db, hid), {
    ...input,
    device: boundDeviceVerdict(input.device),
    cloud: boundCloudVerdict(input.cloud),
    alertText: input.alertText === null ? null : boundText(input.alertText, MAX_TEXT),
    createdAt: serverTimestamp(),
    ack: null,
    notifiedAt: null,
    escalatedAt: null,
  });
  return ref.id;
}

/** Once per event: the rules refuse a second verdict or a status change after the first. */
export async function recordCloudVerdict(
  db: Firestore,
  hid: string,
  eventId: string,
  cloud: CloudVerdict,
  status: "confirmed" | "dismissed",
  alertText?: string,
): Promise<void> {
  await updateDoc(eventRef(db, hid, eventId), {
    cloud: boundCloudVerdict(cloud),
    status,
    ...(alertText !== undefined ? { alertText: boundText(alertText, MAX_TEXT) } : {}),
  });
}

/**
 * Keep the device outcome (fail open) when the cloud gave no verdict: either it could not
 * answer (P06 `undecided`), or, with `stop` (P62), the daily cap or the owner's pause kept it
 * from being asked, and `cloudSkipped` records which. If the rules refuse the stop (rules
 * older than P62), the router's catch retries without it, so the alert still goes out.
 * Once per event, like recordCloudVerdict: the rules allow pending → confirmed only once.
 */
export async function failOpenEvent(
  db: Firestore,
  hid: string,
  eventId: string,
  alertText: string,
  stop?: CloudSkipped,
): Promise<void> {
  await updateDoc(eventRef(db, hid, eventId), {
    status: "confirmed",
    alertText: boundText(alertText, MAX_TEXT),
    // P62: the cap or the owner's pause skipped the cloud; the timeline names it.
    ...(stop ? { cloudSkipped: stop } : {}),
  });
}

/** The event update for a finished check-in: one line, at most 200 chars, stamped by the server. */
export function checkinPatch(r: CheckinResult) {
  const line = r.transcript.replace(/\s+/g, " ").trim();
  return {
    checkin: { outcome: r.outcome, transcript: boundText(line, MAX_CHECKIN_TRANSCRIPT), at: serverTimestamp() },
  };
}

/** Once per event (the rules refuse a second): the hub records the voice check-in (P34). */
export async function recordCheckin(db: Firestore, hid: string, eventId: string, r: CheckinResult): Promise<void> {
  await updateDoc(eventRef(db, hid, eventId), checkinPatch(r));
}

/** "Seen it" / "False alarm". Once per event; `uid` must be the signed-in user. */
export async function ackEvent(db: Firestore, hid: string, eventId: string, uid: string, kind: AckKind): Promise<void> {
  await updateDoc(eventRef(db, hid, eventId), { ack: { by: uid, at: serverTimestamp(), kind } });
}

/** Newest first. Local pending writes arrive with null server timestamps. */
export function watchEvents(
  db: Firestore,
  hid: string,
  cb: (events: EventDoc[]) => void,
  opts: { limit?: number; onError?: (e: Error) => void } = {},
): Unsubscribe {
  const q = query(eventsCol(db, hid), orderBy("createdAt", "desc"), limitTo(opts.limit ?? 50));
  return onSnapshot(
    q,
    (snap) => cb(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as EventDoc)),
    (e) => opts.onError?.(e),
  );
}

/** One event, live. `null` when it does not exist (or was deleted). */
export function watchEvent(
  db: Firestore,
  hid: string,
  eventId: string,
  cb: (e: EventDoc | null) => void,
  onError?: (e: Error) => void,
): Unsubscribe {
  return onSnapshot(
    eventRef(db, hid, eventId),
    (snap) => cb(snap.exists() ? ({ id: snap.id, ...snap.data() } as EventDoc) : null),
    (e) => onError?.(e),
  );
}

/** One-shot: events created at or after `since` (ms), newest first (P36 digest window). */
export async function listEventsSince(db: Firestore, hid: string, since: number, max = 500): Promise<EventDoc[]> {
  const q = query(eventsCol(db, hid), where("createdAt", ">=", Timestamp.fromMillis(since)), orderBy("createdAt", "desc"), limitTo(max));
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }) as EventDoc);
}
