import { useState } from "react";
import type { CustomRuleInput } from "../../../rules/model";
import type { LiveSource } from "../../../sources/types";
import type { HubModelStatus } from "../routerPort";
import { useRuleTest } from "./useRuleTest";

function nanoReason(nano: HubModelStatus): string | null {
  if (nano.state === "available") return null;
  if (nano.state === "downloading")
    return `On-device AI isn't ready on this hub (downloading${nano.progress != null ? ` ${Math.round(nano.progress)}%` : ""}).`;
  return "On-device AI isn't ready on this hub.";
}

/** Try a visual rule's sentence on one live camera, on-device. */
export function RuleTestPanel({
  draft,
  liveSources,
  nano,
  test: injected,
}: {
  draft: CustomRuleInput;
  liveSources: LiveSource[];
  nano: HubModelStatus;
  test?: ReturnType<typeof useRuleTest>;
}) {
  const own = useRuleTest();
  const test = injected ?? own;
  const cams = liveSources.filter((s) => s.status() === "live" && s.modalities.includes("video"));
  const [picked, setPicked] = useState<string | null>(null);
  const source = cams.find((s) => s.id === picked) ?? cams[0];
  const reason = nanoReason(nano);
  const r = test.result;

  return (
    <section className="rule-test" aria-label="Test on a camera">
      <strong>Test on a camera</strong>
      {cams.length === 0 ? (
        <p className="muted small">Start a camera to test this rule.</p>
      ) : (
        <div className="row">
          <select name="camera" autoComplete="off" aria-label="Camera to test" value={source.id} onChange={(e) => setPicked(e.target.value)}>
            {cams.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <button
            className="compact"
            disabled={!!reason || r.status === "running" || draft.detect.trim() === ""}
            onClick={() => void test.run(source, draft.detect)}
          >
            {r.status === "running" ? "Testing…" : "Test now"}
          </button>
        </div>
      )}
      {reason && cams.length > 0 && <p className="muted small">{reason}</p>}
      {r.status === "error" && (
        <p className="field-error" role="alert">
          {r.message}
        </p>
      )}
      {r.status === "done" && (
        <div className="rule-test-result" role="status">
          <div>
            <div className={`rule-test-verdict ${r.match ? "match" : "no-match"}`}>{r.match ? "Match" : "No match"}</div>
            <div className="small">
              {r.confidence.toFixed(2)} confidence{r.note ? ` · “${r.note}”` : ""}
            </div>
            <div className="rule-test-where" translate="no">
              On-device Gemini Nano · {(r.latencyMs / 1000).toFixed(1)} s · this frame stayed on this laptop
            </div>
          </div>
          <img src={r.imageUrl} alt="The frame that was tested" />
        </div>
      )}
    </section>
  );
}
