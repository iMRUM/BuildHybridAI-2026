import type { Severity } from "../../../rules/model";

/** Severity as people read it (brief §1: sentence case, no codes). */
export const SEVERITY_LABEL: Record<Severity, string> = { critical: "Critical", warning: "Warning", info: "Info" };
