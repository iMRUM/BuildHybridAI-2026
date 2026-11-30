import { useRef } from "react";
import { DEFAULT_COOLDOWN_SEC, MAX_COOLDOWN_SEC, type Severity } from "../../../rules/model";
import { durationWords, PLAIN_DECIMAL, splitDuration, toSeconds, type DurationUnit } from "../../../rules/duration";
import { SEVERITY_LABEL } from "./severity";

/** P105: a custom rule's cooldown, as the user chose it. Stored rules keep only seconds. */
export type CooldownChoice = { mode: "default" } | { mode: "custom"; amount: string; unit: DurationUnit };
type Custom = Extract<CooldownChoice, { mode: "custom" }>;

const UNITS: DurationUnit[] = ["seconds", "minutes", "hours"];

/** Custom in the largest whole unit (a cooldown the user stated). */
export const customChoice = (sec: number): Custom => {
  const { amount, unit } = splitDuration(sec);
  return { mode: "custom", amount: String(amount), unit };
};

/** Default when the seconds are the alert type's default, else Custom in the largest whole unit. */
export function choiceFor(sec: number, severity: Severity): CooldownChoice {
  return sec === DEFAULT_COOLDOWN_SEC[severity] ? { mode: "default" } : customChoice(sec);
}

/** The seconds a choice stands for, or null while the custom amount isn't a whole number of seconds. */
export function choiceSeconds(c: CooldownChoice, severity: Severity): number | null {
  return c.mode === "default" ? DEFAULT_COOLDOWN_SEC[severity] : toSeconds(c.amount, c.unit);
}

/** Names the unit the user is typing in (critique: "seconds" read wrong under minutes). */
export function choiceError(c: CooldownChoice, severity: Severity): string | null {
  const sec = choiceSeconds(c, severity);
  if (sec === null) {
    if (c.mode === "custom") {
      if (PLAIN_DECIMAL.test(c.amount.trim())) return "Use whole seconds.";
      return `Enter a number of ${c.unit}, 0 or more.`;
    }
    return null;
  }
  if (sec > MAX_COOLDOWN_SEC) return "Choose up to 24 hours.";
  return null;
}

/** "minute" for 1, "minutes" otherwise; the stored unit value stays plural. */
const unitText = (u: DurationUnit, amount: string) => (Number(amount) === 1 ? u.slice(0, -1) : u);

export function CooldownChooser({
  severity,
  value,
  onChange,
  error,
}: {
  severity: Severity;
  value: CooldownChoice;
  onChange: (c: CooldownChoice) => void;
  error: string | null;
}) {
  // The last custom duration survives a trip through Default (critique P1). P112: remembered when
  // the user leaves Custom, never during render; typed or drafted by the writer alike.
  const lastCustom = useRef<Custom | null>(value.mode === "custom" ? value : null);
  const isCustom = value.mode === "custom";
  const shown: Custom = isCustom ? value : (lastCustom.current ?? customChoice(DEFAULT_COOLDOWN_SEC[severity]));
  const chooseCustom = () => {
    if (!isCustom) onChange(shown);
  };
  const showError = isCustom && error !== null;
  return (
    <fieldset className="field cooldown-chooser">
      <legend>Cooldown</legend>
      <p id="rule-cooldown-hint" className="field-hint">
        How long before this rule can fire again
      </p>
      <label className="cooldown-option">
        <input
          type="radio"
          name="cooldownMode"
          checked={!isCustom}
          aria-describedby="rule-cooldown-hint"
          onChange={() => {
            if (value.mode === "custom") lastCustom.current = value;
            onChange({ mode: "default" });
          }}
        />
        <span>
          Default for {SEVERITY_LABEL[severity]}: {durationWords(DEFAULT_COOLDOWN_SEC[severity])}
        </span>
      </label>
      {/* Not disabled under Default: muted. Pressing or typing in the amount or unit chooses Custom; tabbing through does not. */}
      <div className={`cooldown-option cooldown-custom${isCustom ? "" : " is-idle"}`}>
        <label>
          <input type="radio" name="cooldownMode" checked={isCustom} onChange={chooseCustom} />
          <span>Custom duration</span>
        </label>
        <input
          name="cooldownAmount"
          type="text"
          inputMode="decimal"
          autoComplete="off"
          aria-label="Custom cooldown"
          value={shown.amount}
          aria-invalid={showError ? true : undefined}
          aria-describedby={showError ? "rule-cooldown-error" : undefined}
          onPointerDown={chooseCustom}
          onChange={(e) => onChange({ ...shown, amount: e.target.value })}
        />
        <select
          name="cooldownUnit"
          autoComplete="off"
          aria-label="Unit"
          value={shown.unit}
          onPointerDown={chooseCustom}
          onChange={(e) => onChange({ ...shown, unit: e.target.value as DurationUnit })}
        >
          {UNITS.map((u) => (
            <option key={u} value={u}>
              {unitText(u, shown.amount)}
            </option>
          ))}
        </select>
      </div>
      {/* P112: always mounted, so a screen reader hears the error as it appears while typing. */}
      <p id="rule-cooldown-error" className="field-error" aria-live="polite">
        {showError ? error : null}
      </p>
    </fieldset>
  );
}
