import type { SourceBinding } from "./types";

const KEY = "hearthguard.sourceBindings";

function defaultStorage(): Storage | undefined {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
}

/** This hub's links from source ids to devices or files. Corrupt or blocked storage reads as none. */
export function loadBindings(storage: Storage | undefined = defaultStorage()): Record<string, SourceBinding> {
  try {
    const raw = storage?.getItem(KEY);
    const v: unknown = raw ? JSON.parse(raw) : {};
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, SourceBinding>) : {};
  } catch {
    return {};
  }
}

function write(all: Record<string, SourceBinding>, storage: Storage | undefined): void {
  try {
    storage?.setItem(KEY, JSON.stringify(all));
  } catch {
    // Storage blocked: the binding lasts until reload only.
  }
}

export function saveBinding(id: string, b: SourceBinding, storage: Storage | undefined = defaultStorage()): void {
  write({ ...loadBindings(storage), [id]: b }, storage);
}

export function removeBinding(id: string, storage: Storage | undefined = defaultStorage()): void {
  const all = loadBindings(storage);
  delete all[id];
  write(all, storage);
}
