// P91: the camera card's status badge and its rule chips. Spec:
// docs/superpowers/specs/2026-11-29-p91-camera-card-ready-badge-and-rule-chips-design.md
import { useLayoutEffect, useRef, useState } from "react";
import type { BadgeState, CardBadges, Chip } from "./badges";
import { SevMark } from "./SourceTile";
import { clockDuration, durationWords } from "../../rules/duration";

type Props = {
  badges: CardBadges;
  /** The tile is alarming: its red band already announces, so the badge stays silent. */
  critical: boolean;
  /** Chips shown before "+N more" (tests); without it, the row is measured to two lines. */
  maxVisible?: number;
};

const ROWS = 2;

function statusClass(b: BadgeState): string {
  if (b.kind === "alert") return `card-status status-alert status-${b.severity}`;
  return `card-status status-${b.kind}`;
}

function StatusText({ badge }: { badge: BadgeState }) {
  switch (badge.kind) {
    case "ready":
      return <span>Ready</span>;
    case "checking":
      return <span>Checking…</span>;
    case "alert":
      return <span>{badge.label}</span>;
    case "off":
      return (
        <>
          <span>Not watching</span>
          <span className="status-reason"> · {badge.reason}</span>
        </>
      );
  }
}

function ChipItem({ chip }: { chip: Chip }) {
  const left = chip.cooldownLeft;
  // P106: one phrase for eyes and ears, read from the label (no live region, so no per-tick chatter).
  // It names what the chip means instead of the state ("matched", "cooling").
  const state = left !== null ? `, can re-alert in ${durationWords(left)}` : chip.state === "idle" ? "" : `, ${chip.state}`;
  return (
    <li className={`rule-chip chip-${chip.state} chip-sev-${chip.severity}`} title={chip.name} aria-label={`Rule: ${chip.label}${state}`}>
      <span className="chip-label">
        {chip.state === "matched" && chip.severity !== "info" && <SevMark severity={chip.severity} />}
        {chip.label}
      </span>
      {left !== null ? (
        <span className="chip-caption chip-countdown" aria-hidden="true">
          can re-alert in {clockDuration(left)}
        </span>
      ) : (
        <span className="chip-caption" aria-hidden="true">
          rule
        </span>
      )}
    </li>
  );
}

export function RuleBadges({ badges, critical, maxVisible }: Props) {
  const { badge, chips } = badges;
  const [expanded, setExpanded] = useState(false);
  // Measured limit: Infinity renders every chip so the next layout pass can count two rows of them.
  const [measured, setMeasured] = useState(Infinity);
  const list = useRef<HTMLUListElement>(null);
  // P106: a countdown widens its chip (and "9:55" → "10:00" would not), so its digit count re-measures the row.
  const key = chips.map((c) => `${c.ruleId}:${c.state}:${c.cooldownLeft === null ? "" : clockDuration(c.cooldownLeft).length}`).join("|");

  useLayoutEffect(() => {
    if (maxVisible !== undefined || expanded) return;
    setMeasured(Infinity);
  }, [key, maxVisible, expanded]);

  useLayoutEffect(() => {
    const el = list.current;
    if (!el || maxVisible !== undefined || expanded || measured !== Infinity) return;
    const items = [...el.children].filter((c) => c.tagName === "LI") as HTMLElement[];
    const tops = [...new Set(items.map((i) => i.offsetTop))].sort((a, b) => a - b);
    if (tops.length <= ROWS) return;
    const fit = items.filter((i) => i.offsetTop <= tops[ROWS - 1]).length;
    setMeasured(Math.max(1, fit - 1)); // leave room for "+N more" on the last row
  }, [key, measured, maxVisible, expanded]);

  useLayoutEffect(() => {
    const el = list.current;
    if (!el || maxVisible !== undefined || typeof ResizeObserver === "undefined") return;
    let width = el.clientWidth;
    const ro = new ResizeObserver(() => {
      if (el.clientWidth === width) return;
      width = el.clientWidth;
      setMeasured(Infinity);
    });
    ro.observe(el);
    return () => ro.disconnect();
    // The list only renders once there are chips (rules load after the first render).
  }, [maxVisible, chips.length > 0]);

  const limit = expanded ? Infinity : (maxVisible ?? measured);
  // What fired or is being checked is never folded away (badges.ts puts those first).
  // P106: nor is a rule still cooling down (it comes right after them).
  const lead = chips.filter((c) => c.state === "matched" || c.state === "checking" || c.state === "cooling").length;
  const shown = chips.slice(0, Math.max(limit, lead));
  const hidden = chips.length - shown.length;

  return (
    <div className="card-rules">
      <span className={statusClass(badge)} {...(critical ? {} : { role: "status" })}>
        <StatusText badge={badge} />
      </span>
      {chips.length > 0 && (
        <ul className="rule-chips" ref={list} aria-label="Rules on this camera">
          {shown.map((c) => (
            <ChipItem key={c.ruleId} chip={c} />
          ))}
          {hidden > 0 && (
            <li className="rule-more" role="presentation">
              <button type="button" className="link" onClick={() => setExpanded(true)}>
                +{hidden} more
              </button>
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
