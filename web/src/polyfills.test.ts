import { describe, expect, it } from "vitest";
import { abortSignalAny, installPolyfills } from "./polyfills";

describe("abortSignalAny", () => {
  it("aborts when any input aborts, with that input's reason", () => {
    const a = new AbortController();
    const b = new AbortController();
    const s = abortSignalAny([a.signal, b.signal]);
    expect(s.aborted).toBe(false);
    b.abort("timeout");
    expect(s.aborted).toBe(true);
    expect(s.reason).toBe("timeout");
  });

  it("is aborted at once when an input already is", () => {
    const a = new AbortController();
    a.abort("early");
    const s = abortSignalAny([new AbortController().signal, a.signal]);
    expect(s.aborted).toBe(true);
    expect(s.reason).toBe("early");
  });
});

describe("installPolyfills", () => {
  it("adds AbortSignal.any where it is missing (Chrome < 116: Firebase AI Logic calls it on every request)", () => {
    const fake = { AbortSignal: {} as { any?: unknown } };
    installPolyfills(fake as unknown as typeof globalThis);
    expect(fake.AbortSignal.any).toBe(abortSignalAny);
  });

  it("keeps the browser's own AbortSignal.any", () => {
    const native = () => new AbortController().signal;
    const fake = { AbortSignal: { any: native } };
    installPolyfills(fake as unknown as typeof globalThis);
    expect(fake.AbortSignal.any).toBe(native);
  });
});
