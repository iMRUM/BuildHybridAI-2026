import { db } from "../../../firebase/app";
import type { BuiltinOverride, CustomRuleInput } from "../../../rules/model";
import {
  createCustomRule,
  deleteCustomRule,
  resetBuiltinOverride,
  setBuiltinOverride,
  updateCustomRule,
} from "../../../rules/rulesRepo";

/** What the rules editor writes, bound to one household; injectable for tests. */
export type RulesRepo = {
  setBuiltinOverride(id: string, patch: Omit<BuiltinOverride, "kind">): Promise<void>;
  resetBuiltinOverride(id: string): Promise<void>;
  createCustomRule(input: CustomRuleInput): Promise<string>;
  updateCustomRule(id: string, patch: Partial<CustomRuleInput>): Promise<void>;
  deleteCustomRule(id: string): Promise<void>;
};

export function firebaseRulesRepo(hid: string): RulesRepo {
  return {
    setBuiltinOverride: (id, patch) => setBuiltinOverride(db, hid, id, patch),
    resetBuiltinOverride: (id) => resetBuiltinOverride(db, hid, id),
    createCustomRule: (input) => createCustomRule(db, hid, input),
    updateCustomRule: (id, patch) => updateCustomRule(db, hid, id, patch),
    deleteCustomRule: (id) => deleteCustomRule(db, hid, id),
  };
}
