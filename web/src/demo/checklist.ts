// P38: the demo hub's "What to watch" checklist, as plain rows. The card (DemoChecklist) renders them; this
// file decides what each row is and whether it is ticked, from facts the hub already has.
// Spec: docs/superpowers/specs/2026-11-29-p38-judge-path-checklist-design.md
import type { EventDoc, Source } from "../rules/model";
import { DEMO_SOURCES } from "./catalog";
import { clipsFor } from "./clips";

export type RowState = "done" | "waiting" | "quiet" | "alerted" | "no-clip";
export type ChecklistRow =
  | { kind: "checks"; state: "done" | "waiting"; nano: boolean }
  | { kind: "camera"; sourceId: string; title: string; room: string; state: RowState }
  | { kind: "details"; state: "done" | "waiting" };
export type ChecklistInput = {
  sources: Source[];
  events: EventDoc[];
  nano: boolean;
  cloudVision: boolean;
  detailsOpened: boolean;
  /** Sources already seen firing; the events list holds only the newest 50, so a tick must not fall out with it. */
  fired?: ReadonlySet<string>;
};

/** Sources with an alert that stood: pending (cloud not done) and dismissed (cloud said no) events do not count. */
export function firedSourceIds(events: EventDoc[]): string[] {
  return events.filter((e) => e.status === "confirmed").map((e) => e.sourceId);
}

export function checklistRows({ sources, events, nano, cloudVision, detailsOpened, fired: latched }: ChecklistInput): ChecklistRow[] {
  const fired = new Set([...(latched ?? []), ...firedSourceIds(events)]);
  const cameras: ChecklistRow[] = [];
  for (const s of sources) {
    const demo = DEMO_SOURCES.find((d) => d.id === s.id);
    if (!demo) continue;
    const hit = fired.has(s.id);
    const state: RowState = demo.calm
      ? hit ? "alerted" : "quiet"
      : hit ? "done" : clipsFor(s.id).length === 0 ? "no-clip" : "waiting";
    cameras.push({ kind: "camera", sourceId: s.id, title: demo.title, room: demo.room, state });
  }
  return [
    { kind: "checks", state: nano || cloudVision ? "done" : "waiting", nano },
    ...cameras,
    { kind: "details", state: detailsOpened ? "done" : "waiting" },
  ];
}

/** Every row that can tick has ticked; calm and clipless cameras never hold the checklist open. */
export function checklistComplete(rows: ChecklistRow[]): boolean {
  return rows.every((r) => r.state === "done" || r.state === "quiet" || r.state === "alerted" || r.state === "no-clip");
}
