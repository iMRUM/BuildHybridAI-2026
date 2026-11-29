import { useEffect, useRef, useState } from "react";
import type { SoundDoc } from "../../../actions/soundsRepo";
import type { BuiltinRule, CustomRule, Rule, Source } from "../../../rules/model";
import type { LiveSource } from "../../../sources/types";
import { Empty, ErrorState, Loading } from "../../shell/states";
import type { HubModelStatus } from "../routerPort";
import { BuiltinEditor } from "./BuiltinEditor";
import { CustomEditor } from "./CustomEditor";
import { RuleRow } from "./RuleRow";
import { CollectionPicker } from "./CollectionPicker";
import { useDeferredAction } from "../../household/useDeferredAction";
import { RuleTestPanel } from "./RuleTestPanel";
import type { RulesRepo } from "./rulesRepoPort";
import type { RulesState } from "./useRules";
import { writeRule } from "./writeRule";
import { defaultTextAssistant } from "../../../inference/text";
import type { LiveExampleSource } from "./useLiveExample";
import "./rules.css";

type View = { view: "list" } | { view: "builtin"; id: string } | { view: "custom"; id: string | null } | { view: "new" };

/**
 * The hub's rules editor: a side drawer, so monitoring keeps running underneath. P78 (decision 5): one
 * list, "Your rules" — the rules collection's rules this home uses plus custom ones. "+ New rule" offers
 * the collection's unused rules (Add) or a custom rule. Taking a collection rule out puts it back in the
 * collection, after an 8 s Undo.
 */
export function RulesDrawer({
  state,
  repo,
  sources,
  liveSources,
  uploads,
  nano,
  onPreview,
  onPreviewSpeak,
  onUpload,
  onRemoveSound,
  onClose,
  closeRequest = 0,
  cameras,
  liveExample,
}: {
  /** P85: on-device scene for the new-rule box's example. */
  liveExample?: LiveExampleSource;
  /** Where camera rules run right now (critique 2026-11-28); see RuleRow. */
  cameras?: "laptop" | "cloud" | "paused";
  state: RulesState;
  repo: RulesRepo;
  sources: Source[];
  liveSources: LiveSource[];
  uploads: SoundDoc[];
  nano: HubModelStatus;
  onPreview?: (sound: string) => void;
  onPreviewSpeak?: (text: string) => void;
  /** P78: sounds are uploaded and deleted from a rule's actions. */
  onUpload?: (file: File, name: string) => Promise<string>;
  onRemoveSound?: (id: string) => Promise<void>;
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
  const [newTab, setNewTab] = useState<"collection" | "custom">("collection");
  const undoable = useDeferredAction();
  const [removeError, setRemoveError] = useState<string | null>(null);
  const removeBuiltin = (r: BuiltinRule) => {
    setRemoveError(null);
    undoable.schedule(r.id, `Removed ${r.name}.`, () =>
      repo.setBuiltinOverride(r.id, { enabled: false }).catch((e: unknown) =>
        setRemoveError(`Couldn't remove ${r.name}: ${e instanceof Error ? e.message : String(e)}`),
      ),
    );
  };
  const heading = useRef<HTMLHeadingElement>(null);
  // P88: a new rule starts in the box; other views start at their heading.
  useEffect(() => {
    const box = v.view === "new" ? document.getElementById("rule-describe") : null;
    (box ?? heading.current)?.focus();
  }, [v.view]);
  // P88: "Added Stove left on." after adding a collection rule, back on the list.
  const [added, setAdded] = useState<string | null>(null);
  useEffect(() => {
    if (!added) return;
    const t = setTimeout(() => setAdded(null), 6000);
    return () => clearTimeout(t);
  }, [added]);
  useEffect(() => {
    if (v.view !== "list") setAdded(null);
  }, [v.view]);

  const rules = state.status === "ready" ? state.rules : [];
  const builtins = rules.filter((r): r is BuiltinRule => r.kind === "builtin");
  const customs = rules.filter((r): r is CustomRule => r.kind === "custom");
  const editing = (v.view === "builtin" || v.view === "custom") && v.id !== null ? rules.find((r) => r.id === v.id) : undefined;
  const unused = builtins.filter((r) => !r.enabled);
  const mine: Rule[] = [...builtins.filter((r) => r.enabled && r.id !== undoable.pending?.id), ...customs];
  // P88 (owner): "+ New rule" always opens on Custom.
  const openNew = () => {
    setNewTab("custom");
    setV({ view: "new" });
  };
  // Review I3: a slow write must not pull the user out of whatever they moved on to meanwhile.
  const navSeq = useRef(0);
  useEffect(() => {
    navSeq.current++;
  }, [v, newTab]);
  const dirtyNow = useRef(dirty);
  dirtyNow.current = dirty;
  const addCollection = async (id: string) => {
    const at = navSeq.current;
    const wasDirty = dirtyNow.current;
    await repo.setBuiltinOverride(id, { enabled: true });
    if (navSeq.current !== at || dirtyNow.current !== wasDirty) return;
    go("list");
    setAdded(`Added ${builtins.find((b) => b.id === id)?.name ?? "the rule"}.`);
  };
  const toList = () => go("list");
  const asked = useRef(closeRequest);
  useEffect(() => {
    if (closeRequest === asked.current) return;
    asked.current = closeRequest;
    leave("close");
  }, [closeRequest]);

  const toggle = (r: Rule) => (enabled: boolean) => {
    if (r.kind === "custom") return repo.updateCustomRule(r.id, { enabled });
    if (!enabled) removeBuiltin(r);
    else return repo.setBuiltinOverride(r.id, { enabled });
    return Promise.resolve();
  };
  const row = (r: Rule) => (
    <RuleRow
      key={r.id}
      rule={r}
      sources={sources}
      uploads={uploads}
      onToggle={toggle(r)}
      cameras={cameras}
      onEdit={() => setV(r.kind === "builtin" ? { view: "builtin", id: r.id } : { view: "custom", id: r.id })}
    />
  );

  let title = "Rules";
  if (v.view === "custom") title = v.id === null ? "New rule" : (editing?.name ?? "Rule");
  if (v.view === "new") title = "New rule";
  if (v.view === "builtin") title = editing?.name ?? "Rule";

  let body;
  if (state.status === "loading") body = <Loading label="Loading rules…" />;
  else if (state.status === "error") body = <ErrorState message={`Couldn't load rules: ${state.message}`} onRetry={state.retry} />;
  else if (v.view === "builtin" && editing?.kind === "builtin")
    body = (
      <BuiltinEditor
        key={editing.id}
        rule={editing}
        repo={repo}
        sources={sources}
        uploads={uploads}
        onPreview={onPreview}
        onPreviewSpeak={onPreviewSpeak}
        onUpload={onUpload}
        onRemoveSound={onRemoveSound}
        onDone={toList}
        onDirty={setDirty}
        onRemove={() => {
          removeBuiltin(editing);
          go("list");
        }}
      />
    );
  else if (v.view === "new" && newTab === "collection")
    body = (
      <>
        <NewRuleTabs tab={newTab} onTab={setNewTab} />
        <CollectionPicker rules={unused} onAdd={addCollection} />
      </>
    );
  else if ((v.view === "custom" && (v.id === null || editing?.kind === "custom")) || v.view === "new")
    body = (
      <>
      {v.view === "new" && <NewRuleTabs tab={newTab} onTab={setNewTab} />}
      <CustomEditor
        key={v.view === "custom" ? (v.id ?? "new") : "new"}
        rule={(editing as CustomRule | undefined) ?? null}
        repo={repo}
        sources={sources}
        uploads={uploads}
        writer={(sentence) => writeRule(defaultTextAssistant(), sentence, sources)}
        onPreview={onPreview} onPreviewSpeak={onPreviewSpeak} onUpload={onUpload} onRemoveSound={onRemoveSound}
        testSlot={(draft) => <RuleTestPanel draft={draft} liveSources={liveSources} nano={nano} />}
        liveExample={v.view === "new" ? liveExample : undefined}
        collection={v.view === "new" ? unused : undefined}
        onAddCollection={addCollection}
        onCancel={() => leave("list")}
        onDone={toList}
        onDirty={setDirty}
      />
      </>
    );
  else
    body = (
      <section className="rules-group" aria-labelledby="rules-mine">
        <h3 id="rules-mine">Your rules</h3>
        {mine.length === 0 ? (
          <Empty
            title="No rules yet"
            hint="Add one from the rules collection, or describe something to watch for in one sentence."
            action={{ label: "New rule", onClick: openNew }}
          />
        ) : (
          <ul className="rule-list">{mine.map(row)}</ul>
        )}
      </section>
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
          <button className="primary compact" onClick={openNew}>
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
      {undoable.pending && (
        <p className="banner info undo-toast" role="status">
          {undoable.pending.label}{" "}
          <button type="button" className="compact" onClick={undoable.undo}>
            Undo
          </button>
        </p>
      )}
      {added && (
        <p className="banner info undo-toast" role="status">
          {added}
        </p>
      )}
      {removeError && (
        <p className="banner error" role="alert">
          {removeError}
        </p>
      )}
      <div className="rules-drawer-body">{body}</div>
    </div>
  );
}

/** "+ New rule": a custom rule (first, P88) or one from the rules collection (P78). */
function NewRuleTabs({ tab, onTab }: { tab: "collection" | "custom"; onTab: (t: "collection" | "custom") => void }) {
  return (
    <div className="segmented new-rule-tabs" role="radiogroup" aria-label="Kind of rule">
      <label>
        <input type="radio" name="newRuleKind" checked={tab === "custom"} onChange={() => onTab("custom")} /> Custom
      </label>
      <label>
        <input type="radio" name="newRuleKind" checked={tab === "collection"} onChange={() => onTab("collection")} /> From the rules collection
      </label>
    </div>
  );
}
