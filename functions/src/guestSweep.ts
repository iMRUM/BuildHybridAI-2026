// P14: guest ("Try the demo") households are temporary. Once a day, every anonymous household
// older than 24 h is deleted: its Storage files, its anonymous Auth user, then the household
// document and all of its subcollections. A failure leaves that household for the next run.
import { FieldPath, type DocumentSnapshot, type Firestore } from "firebase-admin/firestore";

export const GUEST_MAX_AGE_MS = 24 * 60 * 60 * 1000;

export type SweepDeps = {
  now(): number;
  deleteUser(uid: string): Promise<void>;
  deleteFiles(prefix: string): Promise<void>;
};

export type SweepResult = { deleted: number; kept: number; failed: number };

function isOld(snap: DocumentSnapshot, cutoffMs: number): boolean {
  const at = snap.get("createdAt") as { toMillis?: () => number } | undefined;
  // A guest household without a creation time is broken; treat it as old.
  return typeof at?.toMillis !== "function" || at.toMillis() < cutoffMs;
}

const userGone = (e: unknown) => (e as { code?: unknown } | null)?.code === "auth/user-not-found";

export async function sweepGuestHouseholds(
  db: Firestore,
  deps: SweepDeps,
  opts: { maxAgeMs?: number; pageSize?: number; maxPerRun?: number } = {},
): Promise<SweepResult> {
  const { maxAgeMs = GUEST_MAX_AGE_MS, pageSize = 200, maxPerRun = 1000 } = opts;
  const cutoff = deps.now() - maxAgeMs;
  const result: SweepResult = { deleted: 0, kept: 0, failed: 0 };
  // Equality on one field only, ordered by id: no composite index needed.
  const base = db.collection("households").where("anonymous", "==", true).orderBy(FieldPath.documentId()).limit(pageSize);
  let last: DocumentSnapshot | undefined;
  for (;;) {
    const page = await (last ? base.startAfter(last) : base).get();
    for (const snap of page.docs) {
      if (result.deleted >= maxPerRun) return result;
      if (!isOld(snap, cutoff)) {
        result.kept++;
        continue;
      }
      try {
        await deps.deleteFiles(`households/${snap.id}/`);
        try {
          await deps.deleteUser(snap.id);
        } catch (e) {
          if (!userGone(e)) throw e;
        }
        await db.recursiveDelete(snap.ref);
        result.deleted++;
      } catch (e) {
        result.failed++;
        console.warn(`guest sweep: ${snap.id} failed`, e);
      }
    }
    if (page.size < pageSize) return result;
    last = page.docs[page.docs.length - 1];
  }
}
