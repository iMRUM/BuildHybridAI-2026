import { useState } from "react";
import { db } from "../../firebase/app";
import type { ActionLogEntry, ActionRunner } from "../../actions/runner";
import type { SoundDoc } from "../../actions/soundsRepo";
import { BUILTIN_SOUNDS, type Action, type CustomRule, type CustomRuleInput, type SoundTarget, SOUND_TARGETS } from "../../rules/model";
import { createCustomRule } from "../../rules/rulesRepo";
import type { LiveSource } from "../../sources/types";
import { useRunnerTick } from "./useActionRunner";

export const TEST_RULE_NAME = "Cat on the kitchen counter";
/** Picker values that are not sounds (P35): a spoken phrase, and a critical read-aloud + siren. */
export const SPEAK_TEST = "__speak";
export const CRITICAL_TEST = "__critical";
const TEST_PHRASE = "Off the counter!";
const CRITICAL_TEXT = "Smoke near the stove in the Kitchen and no one is in the room.";

function testAction(sound: string, on: SoundTarget): Action {
  return sound === SPEAK_TEST ? { type: "speak", text: TEST_PHRASE, on } : { type: "sound", sound, on };
}

export function testRuleInput(sound: string): CustomRuleInput {
  return {
    name: TEST_RULE_NAME,
    modality: "visual",
    detect: "A cat is standing or sitting on the kitchen counter.",
    sources: "all",
    severity: "info",
    actions: [testAction(sound, "detecting")],
    cooldownSec: 30,
    confirmInCloud: false,
    enabled: true,
  };
}

const time = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });

/** `?debug=actions` only: create the cat test rule, fire a synthetic action, and read the runner log. */
export function TestActionsPanel({
  hid,
  runner,
  sources,
  uploads,
  createRule = (input) => createCustomRule(db, hid, input),
  now = Date.now,
  onSimulateFall,
}: {
  hid: string;
  runner: ActionRunner | null;
  sources: LiveSource[];
  uploads: SoundDoc[];
  createRule?: (input: CustomRuleInput) => Promise<string>;
  now?: () => number;
  /** P34: writes a confirmed fall event on the source and starts its voice check-in; resolves to the event id. */
  onSimulateFall?: (source: LiveSource) => Promise<string>;
}) {
  useRunnerTick(runner);
  const [sound, setSound] = useState<string>("bark");
  const [sourceId, setSourceId] = useState<string>("");
  const [on, setOn] = useState<SoundTarget>("detecting");
  const [note, setNote] = useState<string | null>(null);
  const source = sources.find((s) => s.id === sourceId) ?? sources[0];

  const create = async () => {
    try {
      const id = await createRule(testRuleInput(sound));
      setNote(`Created rule "${TEST_RULE_NAME}" (${id}).`);
    } catch (e) {
      setNote(`Couldn't create the rule: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  const fire = () => {
    if (!runner || !source) return;
    const at = now();
    const critical = sound === CRITICAL_TEST;
    const rule: CustomRule = { id: "test-rule", kind: "custom", ...testRuleInput(critical ? "bark" : sound), name: "Test action" };
    rule.actions = critical ? [{ type: "siren" }] : [testAction(sound, on)];
    if (critical) rule.severity = "critical";
    void runner.handle({
      eventId: `test-${at}`,
      rule,
      source: { id: source.id, name: source.name, room: source.room, kind: source.kind, modalities: source.modalities },
      at,
      ...(critical ? { alertText: CRITICAL_TEXT } : {}),
    });
  };

  const simulateFall = async () => {
    if (!onSimulateFall || !source) return;
    try {
      const id = await onSimulateFall(source);
      setNote(`Fall event ${id} written; checking in on ${source.name}.`);
    } catch (e) {
      setNote(`Couldn't simulate the fall: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  const log: ActionLogEntry[] = runner?.log() ?? [];
  return (
    <details className="hub-panel" open>
      <summary>Test actions</summary>
      <div className="test-actions">
        <label>
          Sound{" "}
          <select name="sound" autoComplete="off" value={sound} onChange={(e) => setSound(e.target.value)}>
            {BUILTIN_SOUNDS.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
            <option value={SPEAK_TEST}>Spoken: “{TEST_PHRASE}”</option>
            <option value={CRITICAL_TEST}>Critical alert (read aloud, then siren)</option>
            {uploads.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </select>
        </label>
        <button onClick={() => void create()} disabled={sound === CRITICAL_TEST}>Create test rule</button>
        <label>
          Source{" "}
          <select name="source" autoComplete="off" value={source?.id ?? ""} onChange={(e) => setSourceId(e.target.value)}>
            {sources.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.kind})
              </option>
            ))}
          </select>
        </label>
        <label>
          Play on{" "}
          <select name="playOn" autoComplete="off" value={on} onChange={(e) => setOn(e.target.value as SoundTarget)}>
            {SOUND_TARGETS.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </label>
        <button onClick={fire} disabled={!runner || !source}>
          Fire test action
        </button>
        {onSimulateFall && (
          <button onClick={() => void simulateFall()} disabled={!source}>
            Simulate a fall
          </button>
        )}
      </div>
      {note && <p className="muted small">{note}</p>}
      <table className="hub-decisions">
        <caption>Action log</caption>
        <tbody>
          {log.length === 0 ? (
            <tr>
              <td className="muted">Nothing yet.</td>
            </tr>
          ) : (
            log.map((l, i) => (
              <tr key={`${l.at}-${i}`}>
                <td>{time(l.at)}</td>
                <td>{l.ruleName}</td>
                <td>{l.sound}</td>
                <td>{l.device}</td>
                <td>
                  {l.result}
                  {l.reason ? `: ${l.reason}` : ""}
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </details>
  );
}
