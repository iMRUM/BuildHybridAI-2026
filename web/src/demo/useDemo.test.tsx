import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import type { User } from "firebase/auth";
import { AuthProvider } from "../auth/AuthProvider";
import { DemoModePicker } from "./DemoModePicker";
import { startDemo } from "./useDemo";

describe("startDemo", () => {
  it("signs in as a guest and seeds that guest's household", async () => {
    const calls: string[] = [];
    await startDemo(false, {
      signIn: async () => (calls.push("signIn"), { uid: "g1", isAnonymous: true }),
      signOut: async () => void calls.push("signOut"),
      seed: async (u) => void calls.push(`seed:${u.uid}`),
    });
    expect(calls).toEqual(["signIn", "seed:g1"]);
  });
  it("restarts with a fresh guest: signs out first, then seeds the new uid", async () => {
    const calls: string[] = [];
    await startDemo(true, {
      signIn: async () => (calls.push("signIn"), { uid: "g2", isAnonymous: true }),
      signOut: async () => void calls.push("signOut"),
      seed: async (u) => void calls.push(`seed:${u.uid}`),
    });
    expect(calls).toEqual(["signOut", "signIn", "seed:g2"]);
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
