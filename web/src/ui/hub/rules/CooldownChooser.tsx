import { DEFAULT_COOLDOWN_SEC, MAX_COOLDOWN_SEC, type Severity } from "../../../rules/model";
import { durationWords, splitDuration, toSeconds, type DurationUnit } from "../../../rules/duration";
import { SEVERITY_LABEL } from "./severity";

/** P105: a custom rule's cooldown, as the user chose it. Stored rules keep only seconds. */
export type CooldownChoice = { mode: "default" } | { mode: "custom"; amount: string; unit: DurationUnit };

const UNITS: DurationUnit[] = ["seconds", "minutes", "hours"];

const custom = (sec: number): CooldownChoice => {
  const { amount, unit } = splitDuration(sec);
  return { mode: "custom", amount: String(amount), unit };
};

/** Default when the seconds are the alert type's default, else Custom in the largest whole unit. */
export function choiceFor(sec: number, severity: Severity): CooldownChoice {
  return sec === DEFAULT_COOLDOWN_SEC[severity] ? { mode: "default" } : custom(sec);
}

/** The seconds a choice stands for, or null while the custom amount isn't a whole number of seconds. */
export function choiceSeconds(c: CooldownChoice, severity: Severity): number | null {
  return c.mode === "default" ? DEFAULT_COOLDOWN_SEC[severity] : toSeconds(c.amount, c.unit);
}

export function choiceError(c: CooldownChoice, severity: Severity): string | null {
  const sec = choiceSeconds(c, severity);
  if (sec === null) return "Enter a whole number of seconds, 0 or more.";
  if (sec > MAX_COOLDOWN_SEC) return "Choose up to 24 hours.";
  return null;
}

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
  const isCustom = value.mode === "custom";
  const amount = isCustom ? value.amount : String(splitDuration(DEFAULT_COOLDOWN_SEC[severity]).amount);
  const unit = isCustom ? value.unit : splitDuration(DEFAULT_COOLDOWN_SEC[severity]).unit;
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
          onChange={() => onChange({ mode: "default" })}
        />
        Default for {SEVERITY_LABEL[severity]}: {durationWords(DEFAULT_COOLDOWN_SEC[severity])}
      </label>
      <div className="cooldown-option cooldown-custom">
        <label>
          <input type="radio" name="cooldownMode" checked={isCustom} onChange={() => onChange(custom(DEFAULT_COOLDOWN_SEC[severity]))} />
          Custom duration
        </label>
        <input
          name="cooldownAmount"
          type="text"
          inputMode="decimal"
          autoComplete="off"
          aria-label="Custom cooldown"
          disabled={!isCustom}
          value={amount}
          aria-invalid={isCustom && error ? true : undefined}
          aria-describedby={isCustom && error ? "rule-cooldown-error" : undefined}
          onChange={(e) => onChange({ mode: "custom", amount: e.target.value, unit })}
        />
        <select name="cooldownUnit" autoComplete="off" aria-label="Unit" disabled={!isCustom} value={unit} onChange={(e) => onChange({ mode: "custom", amount, unit: e.target.value as DurationUnit })}>
          {UNITS.map((u) => (
            <option key={u} value={u}>
              {u}
            </option>
          ))}
        </select>
      </div>
      {isCustom && error && (
        <p id="rule-cooldown-error" className="field-error">
          {error}
        </p>
      )}
    </fieldset>
  );
}
