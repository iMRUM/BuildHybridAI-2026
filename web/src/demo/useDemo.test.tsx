import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import userEvent from "@testing-library/user-event";
import type { User } from "firebase/auth";
import { AuthProvider } from "../auth/AuthProvider";
import { DemoModePicker } from "./DemoModePicker";
import { clearDemoError, demoError, demoExpired, expireDemo, startDemo, useRestartDemoAction } from "./useDemo";

describe("expireDemo (P82)", () => {
  const deps = { signIn: async () => ({ uid: "g2", isAnonymous: true }), signOut: async () => {}, prepare: async () => {} };
  const as = (uid: string | null, signOut: () => Promise<void> = async () => {}) => ({ currentUid: () => uid, signOut });
  afterEach(() => startDemo(false, deps));

  it("marks the demo expired and signs the guest out, until the next demo starts", async () => {
    const signOut = vi.fn(async () => {});
    await expireDemo("g1", as("g1", signOut));
    expect(demoExpired()).toBe(true);
    expect(signOut).toHaveBeenCalledTimes(1);
    clearDemoError();
    expect(demoExpired()).toBe(true);
    await startDemo(false, deps);
    expect(demoExpired()).toBe(false);
  });

  it("keeps the notice when signing out fails, and does not throw", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await expect(expireDemo("g1", as("g1", async () => Promise.reject(new Error("offline"))))).resolves.toBeUndefined();
    expect(demoExpired()).toBe(true);
    warn.mockRestore();
  });

  it("with nobody signed in, shows the notice without signing out (P104)", async () => {
    const signOut = vi.fn(async () => {});
    await expireDemo("g1", as(null, signOut));
    expect(demoExpired()).toBe(true);
    expect(signOut).not.toHaveBeenCalled();
  });

  it("leaves someone else alone: no notice, no sign-out (P104)", async () => {
    const signOut = vi.fn(async () => {});
    await expireDemo("g1", as("g2", signOut));
    expect(demoExpired()).toBe(false);
    expect(signOut).not.toHaveBeenCalled();
  });
});

describe("startDemo", () => {
  it("remembers why a restart failed after the picker is gone, until the next try (P14 review)", async () => {
    const deps = {
      signIn: async () => Promise.reject(new Error("offline")),
      signOut: async () => {},
      prepare: async () => {},
    };
    await expect(startDemo(true, deps)).rejects.toThrow("offline");
    expect(demoError()).toMatch(/Couldn't start the demo \(offline\)/);
    clearDemoError();
    expect(demoError()).toBeNull();
  });

  it("signs in as a guest and prepares that guest's household (P87: the picker seeds it)", async () => {
    const calls: string[] = [];
    await startDemo(false, {
      signIn: async () => (calls.push("signIn"), { uid: "g1", isAnonymous: true }),
      signOut: async () => void calls.push("signOut"),
      prepare: async (u) => void calls.push(`prepare:${u.uid}`),
    });
    expect(calls).toEqual(["signIn", "prepare:g1"]);
  });
  it("restarts with a fresh guest: signs out first, then seeds the new uid", async () => {
    const calls: string[] = [];
    await startDemo(true, {
      signIn: async () => (calls.push("signIn"), { uid: "g2", isAnonymous: true }),
      signOut: async () => void calls.push("signOut"),
      prepare: async (u) => void calls.push(`prepare:${u.uid}`),
    });
    expect(calls).toEqual(["signOut", "signIn", "prepare:g2"]);
  });
});

function picker(user: Partial<User> | null) {
  render(
    <AuthProvider value={{ user: user as User | null, loading: false }}>
      <MemoryRouter>
        <DemoModePicker />
      </MemoryRouter>
    </AuthProvider>,
  );
}

describe("DemoModePicker", () => {
  it("offers Restart the demo to a guest", () => {
    picker({ uid: "g1", isAnonymous: true });
    expect(screen.getByRole("button", { name: "Restart the demo" })).toBeInTheDocument();
  });
  it("offers nothing extra to a Google user", () => {
    picker({ uid: "u1", isAnonymous: false });
    expect(screen.queryByRole("button", { name: /demo/i })).toBeNull();
  });
});

describe("Restart the demo (P87)", () => {
  it("starts a fresh guest, then opens the camera picker", async () => {
    const assign = vi.fn();
    vi.stubGlobal("location", { ...window.location, assign });
    try {
      render(
        <AuthProvider value={{ user: { uid: "g1", isAnonymous: true } as User, loading: false }}>
          <MemoryRouter>
            <RestartProbe />
          </MemoryRouter>
        </AuthProvider>,
      );
      await userEvent.click(screen.getByRole("button", { name: "Restart the demo" }));
      await vi.waitFor(() => expect(assign).toHaveBeenCalledWith("/demo/cameras"));
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

function RestartProbe() {
  const { action } = useRestartDemoAction(async () => {});
  return <button onClick={action.onClick}>{action.label}</button>;
}
