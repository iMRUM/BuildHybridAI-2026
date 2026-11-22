import { useEffect, useRef, useState } from "react";
import type { SoundDoc } from "../../../actions/soundsRepo";
import type { BuiltinRule, CustomRule, Rule, Source } from "../../../rules/model";
import type { LiveSource } from "../../../sources/types";
import { Empty, ErrorState, Loading } from "../../shell/states";
import type { HubModelStatus } from "../routerPort";
import { BuiltinEditor } from "./BuiltinEditor";
import { CustomEditor } from "./CustomEditor";
import { RuleRow } from "./RuleRow";
import { RuleTestPanel } from "./RuleTestPanel";
import type { RulesRepo } from "./rulesRepoPort";
import type { RulesState } from "./useRules";
import { writeRule } from "./writeRule";
import { defaultTextAssistant } from "../../../inference/text";
import "./rules.css";

type View = { view: "list" } | { view: "builtin"; id: string } | { view: "custom"; id: string | null };

/** The hub's rules editor: a side drawer, so monitoring keeps running underneath. */
export function RulesDrawer({
  state,
  repo,
  sources,
  liveSources,
  uploads,
  nano,
  onPreview,
  onPreviewSpeak,
  onClose,
  closeRequest = 0,
}: {
  state: RulesState;
  repo: RulesRepo;
  sources: Source[];
  liveSources: LiveSource[];
  uploads: SoundDoc[];
  nano: HubModelStatus;
  onPreview?: (sound: string) => void;
  onPreviewSpeak?: (text: string) => void;
  onClose: () => void;
  /** Bumped by the hub bar's Rules button: close, but ask first if an editor has unsaved changes (P43). */
  closeRequest?: number;
}) {
  const [v, setV] = useState<View>({ view: "list" });
  // Unsaved changes in an editor (P43): leaving asks first, inline (no confirm(), the hub keeps running).
  const [dirty, setDirty] = useState(false);
  const [leaving, setLeaving] = useState<null | "list" | "close">(null);
  const leave = (to: "list" | "close") => {
    if (dirty && v.view !== "list") return setLeaving(to);
    go(to);
  };
  const go = (to: "list" | "close") => {
    setLeaving(null);
    setDirty(false);
    if (to === "close") onClose();
    else setV({ view: "list" });
  };
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), [v.view]);

  const rules = state.status === "ready" ? state.rules : [];
  const builtins = rules.filter((r): r is BuiltinRule => r.kind === "builtin");
  const customs = rules.filter((r): r is CustomRule => r.kind === "custom");
  const editing = v.view !== "list" && v.id !== null ? rules.find((r) => r.id === v.id) : undefined;
  const toList = () => go("list");
  const asked = useRef(closeRequest);
  useEffect(() => {
    if (closeRequest === asked.current) return;
    asked.current = closeRequest;
    leave("close");
  }, [closeRequest]);

  const toggle = (r: Rule) => (enabled: boolean) =>
    r.kind === "builtin" ? repo.setBuiltinOverride(r.id, { enabled }) : repo.updateCustomRule(r.id, { enabled });
  const row = (r: Rule) => (
    <RuleRow
      key={r.id}
      rule={r}
      sources={sources}
      uploads={uploads}
      onToggle={toggle(r)}
      onEdit={() => setV(r.kind === "builtin" ? { view: "builtin", id: r.id } : { view: "custom", id: r.id })}
    />
  );

  let title = "Rules";
  if (v.view === "custom") title = v.id === null ? "New rule" : (editing?.name ?? "Rule");
  if (v.view === "builtin") title = editing?.name ?? "Rule";

  let body;
  if (state.status === "loading") body = <Loading label="Loading rules…" />;
  else if (state.status === "error") body = <ErrorState message={`Couldn't load rules: ${state.message}`} onRetry={state.retry} />;
  else if (v.view === "builtin" && editing?.kind === "builtin")
    body = <BuiltinEditor key={editing.id} rule={editing} repo={repo} sources={sources} uploads={uploads} onPreview={onPreview} onPreviewSpeak={onPreviewSpeak} onDone={toList} onDirty={setDirty} />;
  else if (v.view === "custom" && (v.id === null || editing?.kind === "custom"))
    body = (
      <CustomEditor
        key={v.id ?? "new"}
        rule={(editing as CustomRule | undefined) ?? null}
        repo={repo}
        sources={sources}
        uploads={uploads}
        writer={(sentence) => writeRule(defaultTextAssistant(), sentence, sources)}
        onPreview={onPreview} onPreviewSpeak={onPreviewSpeak}
        testSlot={(draft) => <RuleTestPanel draft={draft} liveSources={liveSources} nano={nano} />}
        onDone={toList}
        onDirty={setDirty}
      />
    );
  else
    body = (
      <>
        <section className="rules-group" aria-labelledby="rules-builtin">
          <h3 id="rules-builtin">Built-in</h3>
          <ul className="rule-list">{builtins.map(row)}</ul>
        </section>
        <section className="rules-group" aria-labelledby="rules-mine">
          <h3 id="rules-mine">Your rules</h3>
          {customs.length === 0 ? (
            <Empty
              title="No custom rules yet"
              hint="Describe something to watch for in one sentence, like “a cat on the kitchen counter”."
              action={{ label: "New rule", onClick: () => setV({ view: "custom", id: null }) }}
            />
          ) : (
            <ul className="rule-list">{customs.map(row)}</ul>
          )}
        </section>
      </>
    );

  return (
    <div
      className="drawer rules-drawer"
      role="dialog"
      aria-modal="false"
      aria-labelledby="rules-drawer-title"
      onKeyDown={(e) => {
        if (e.key === "Escape") leave("close");
      }}
    >
      <div className="rules-drawer-head">
        {v.view !== "list" && (
          <button className="icon" aria-label="Back to rules" onClick={() => leave("list")}>
            ←
          </button>
        )}
        <h2 id="rules-drawer-title" ref={heading} tabIndex={-1}>
          {title}
        </h2>
        <span className="spacer" />
        {v.view === "list" && state.status === "ready" && (
          <button className="primary compact" onClick={() => setV({ view: "custom", id: null })}>
            + New rule
          </button>
        )}
        <button className="icon" aria-label="Close rules" onClick={() => leave("close")}>
          ×
        </button>
      </div>
      {leaving && (
        <div className="banner warn rules-leave" role="alert">
          <span>Discard your changes?</span>
          <button type="button" className="compact" onClick={() => go(leaving)}>
            Discard changes
          </button>
          <button type="button" className="compact primary" onClick={() => setLeaving(null)}>
            Keep editing
          </button>
        </div>
      )}
      <div className="rules-drawer-body">{body}</div>
    </div>
  );
}
