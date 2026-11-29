import {
  addDoc,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Firestore,
  type QuerySnapshot,
  type Unsubscribe,
} from "firebase/firestore";
import { isBuiltinId } from "./builtins";
import { effectiveRules } from "./merge";
import {
  validateActions,
  validateCooldown,
  validateCustomRule,
  validateSources,
  type BuiltinOverride,
  type CustomRule,
  type CustomRuleInput,
  type Rule,
} from "./model";

const rulesCol = (db: Firestore, hid: string) => collection(db, `households/${hid}/rules`);
const ruleRef = (db: Firestore, hid: string, id: string) => doc(db, `households/${hid}/rules/${id}`);

const CUSTOM_FIELDS = [
  "name",
  "label",
  "modality",
  "detect",
  "sources",
  "severity",
  "actions",
  "cooldownSec",
  "confirmInCloud",
  "enabled",
] as const;

function pickCustom(d: Record<string, unknown>): CustomRuleInput {
  const out: Record<string, unknown> = {};
  for (const k of CUSTOM_FIELDS) out[k] = d[k];
  // P91: the short label is optional; a blank or absent one is no key at all (old docs, old clients).
  if (typeof out.label !== "string" || !out.label.trim()) delete out.label;
  return out as CustomRuleInput;
}

function fromSnapshot(snap: QuerySnapshot): Rule[] {
  const overrides: Record<string, BuiltinOverride> = {};
  const customs: CustomRule[] = [];
  for (const d of snap.docs) {
    const data = d.data();
    if (data.kind === "builtin") {
      const { updatedAt: _u, ...o } = data;
      overrides[d.id] = o as BuiltinOverride;
    } else if (data.kind === "custom") {
      customs.push({ id: d.id, kind: "custom", ...pickCustom(data) });
    }
  }
  return effectiveRules(overrides, customs);
}

/** Built-in defaults merged with this household's overrides, then its custom rules. */
export async function listRules(db: Firestore, hid: string): Promise<Rule[]> {
  return fromSnapshot(await getDocs(rulesCol(db, hid)));
}

export function watchRules(
  db: Firestore,
  hid: string,
  cb: (rules: Rule[]) => void,
  onError?: (e: Error) => void,
): Unsubscribe {
  return onSnapshot(rulesCol(db, hid), (snap) => cb(fromSnapshot(snap)), (e) => onError?.(e));
}

/** Partial: only the given fields change; the others keep their current value or default. */
export async function setBuiltinOverride(
  db: Firestore,
  hid: string,
  id: string,
  patch: Omit<BuiltinOverride, "kind">,
): Promise<void> {
  if (!isBuiltinId(id)) throw new Error(`unknown built-in: ${id}`);
  const errs = [
    ...(patch.actions !== undefined ? validateActions(patch.actions) : []),
    ...(patch.sources !== undefined ? validateSources(patch.sources) : []),
    ...(patch.cooldownSec !== undefined ? validateCooldown(patch.cooldownSec) : []),
    ...(patch.enabled !== undefined && typeof patch.enabled !== "boolean" ? ["enabled must be true or false"] : []),
  ];
  if (errs.length) throw new Error(errs.join("; "));
  const fields: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(patch)) if (v !== undefined) fields[k] = v;
  await setDoc(ruleRef(db, hid, id), { kind: "builtin", ...fields, updatedAt: serverTimestamp() }, { merge: true });
}

/** Creates a custom rule; with `id` (the demo's fixed rule) at that id, else at a new one. */
export async function createCustomRule(db: Firestore, hid: string, input: CustomRuleInput, id?: string): Promise<string> {
  const picked = pickCustom(input as unknown as Record<string, unknown>);
  const errs = validateCustomRule(picked);
  if (errs.length) throw new Error(errs.join("; "));
  const data = {
    kind: "custom",
    ...picked,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (id) {
    await setDoc(ruleRef(db, hid, id), data);
    return id;
  }
  const ref = await addDoc(rulesCol(db, hid), data);
  return ref.id;
}

/** Validates the rule as it will be after the patch, then writes only the patch. */
export async function updateCustomRule(
  db: Firestore,
  hid: string,
  id: string,
  patch: Partial<CustomRuleInput>,
): Promise<void> {
  if (isBuiltinId(id)) throw new Error(`${id} is a built-in; use setBuiltinOverride`);
  const snap = await getDoc(ruleRef(db, hid, id));
  if (!snap.exists() || snap.data().kind !== "custom") throw new Error(`no custom rule ${id}`);
  const fields: Record<string, unknown> = {};
  for (const k of CUSTOM_FIELDS) if (patch[k] !== undefined) fields[k] = patch[k];
  // P91: a blank label clears it, so the card falls back to the name.
  const clearLabel = typeof fields.label === "string" && !fields.label.trim();
  if (clearLabel) delete fields.label;
  const errs = validateCustomRule(pickCustom({ ...snap.data(), ...fields, ...(clearLabel && { label: undefined }) }));
  if (errs.length) throw new Error(errs.join("; "));
  await updateDoc(ruleRef(db, hid, id), { ...fields, ...(clearLabel && { label: deleteField() }), updatedAt: serverTimestamp() });
}

export async function deleteCustomRule(db: Firestore, hid: string, id: string): Promise<void> {
  if (isBuiltinId(id)) throw new Error(`${id} is a built-in and cannot be deleted; turn it off instead`);
  await deleteDoc(ruleRef(db, hid, id));
}

/**
 * Back to the built-in defaults (P15). Overwrites the override doc with no fields rather than
 * deleting it: the security rules never let a built-in's doc be deleted.
 */
export async function resetBuiltinOverride(db: Firestore, hid: string, id: string): Promise<void> {
  if (!isBuiltinId(id)) throw new Error(`unknown built-in: ${id}`);
  await setDoc(ruleRef(db, hid, id), { kind: "builtin", updatedAt: serverTimestamp() });
}
