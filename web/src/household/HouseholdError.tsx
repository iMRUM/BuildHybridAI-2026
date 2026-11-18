import { HOUSEHOLD_ERROR_TEXT } from "./errors";
import type { HouseholdState } from "./useHousehold";

/** A screen-body household error in plain words; the raw text stays in the tooltip for debugging. */
export function HouseholdError({ state }: { state: Extract<HouseholdState, { status: "error" }> }) {
  return (
    <p className="error" title={state.message}>
      {HOUSEHOLD_ERROR_TEXT[state.kind]}
    </p>
  );
}
