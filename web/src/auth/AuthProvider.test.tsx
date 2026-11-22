import { act, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { User } from "firebase/auth";
import { AuthProvider, useAuth } from "./AuthProvider";

function Probe() {
  const { user, loading, codeError } = useAuth();
  return <p data-testid="state">{`${loading ? "loading" : "ready"}|${user?.uid ?? "none"}|${codeError ?? ""}`}</p>;
}
const state = () => screen.getByTestId("state").textContent;

function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

/** A fake auth listener the test drives. */
function fakeListen() {
  let cb: ((u: User | null) => void) | null = null;
  return {
    listen: (f: (u: User | null) => void) => {
      cb = f;
      return () => {};
    },
    emit: (u: User | null) => act(() => cb?.(u)),
  };
}
const userOf = (uid: string) => ({ uid }) as User;

describe("AuthProvider sign-in code", () => {
  it("stays loading until the code is redeemed, then shows the signed-in user", async () => {
    const l = fakeListen();
    const r = deferred<string | null>();
    let current: User | null = null;
    render(
      <AuthProvider listen={l.listen} redeem={() => r.promise} currentUser={() => current}>
        <Probe />
      </AuthProvider>,
    );
    l.emit(null);
    expect(state()).toBe("loading|none|");
    current = userOf("u1");
    await act(async () => r.resolve(null));
    expect(state()).toBe("ready|u1|");
  });

  it("replaces a guest session with the redeemed user at once", async () => {
    const l = fakeListen();
    const r = deferred<string | null>();
    let current: User | null = userOf("guest");
    render(
      <AuthProvider listen={l.listen} redeem={() => r.promise} currentUser={() => current}>
        <Probe />
      </AuthProvider>,
    );
    l.emit(userOf("guest"));
    current = userOf("owner");
    await act(async () => r.resolve(null));
    expect(state()).toBe("ready|owner|");
  });

  it("finishes loading and exposes the reason when the code fails", async () => {
    const l = fakeListen();
    render(
      <AuthProvider listen={l.listen} redeem={async () => "This sign-in code has expired."} currentUser={() => null}>
        <Probe />
      </AuthProvider>,
    );
    l.emit(null);
    await act(async () => {});
    expect(state()).toBe("ready|none|This sign-in code has expired.");
  });

  it("clears a code error once someone signs in", async () => {
    const l = fakeListen();
    render(
      <AuthProvider listen={l.listen} redeem={async () => "expired"} currentUser={() => null}>
        <Probe />
      </AuthProvider>,
    );
    l.emit(null);
    await act(async () => {});
    expect(state()).toBe("ready|none|expired");
    l.emit(userOf("u3"));
    expect(state()).toBe("ready|u3|");
  });

  it("without a code, is ready once the listener reports", async () => {
    const l = fakeListen();
    const redeem = vi.fn(async () => null);
    render(
      <AuthProvider listen={l.listen} redeem={redeem} currentUser={() => null}>
        <Probe />
      </AuthProvider>,
    );
    await act(async () => {});
    expect(state()).toBe("loading|none|");
    l.emit(userOf("u2"));
    expect(state()).toBe("ready|u2|");
    expect(redeem).toHaveBeenCalledOnce();
  });
});
