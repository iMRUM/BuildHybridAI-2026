import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { User } from "firebase/auth";
import { AuthProvider } from "./AuthProvider";
import { SignIn } from "./SignIn";
import { clearDemoError, clearDemoExpired, demoExpired, expireDemo, startDemo } from "../demo/useDemo";

function renderSignIn(codeError: string | null) {
  render(
    <AuthProvider value={{ user: null, loading: false, codeError }}>
      <MemoryRouter initialEntries={["/signin"]}>
        <SignIn signInGoogle={async () => {}} startDemo={async () => {}} />
      </MemoryRouter>
    </AuthProvider>,
  );
}

describe("SignIn", () => {
  it("shows why a hub sign-in code failed", () => {
    renderSignIn("This sign-in code has expired. Show the pairing QR on your hub again.");
    expect(screen.getByRole("alert").textContent).toBe(
      "This sign-in code has expired. Show the pairing QR on your hub again.",
    );
  });
  it("follows the device's theme instead of forcing dark (P90)", () => {
    document.documentElement.dataset.theme = "light";
    renderSignIn(null);
    expect(document.documentElement.dataset.theme).toBe("light");
    delete document.documentElement.dataset.theme;
  });
  it("sits on the full painting with its name and both buttons (P78)", () => {
    renderSignIn(null);
    const painted = document.querySelector(".painted");
    expect(painted).not.toBeNull();
    expect(painted).toContainElement(screen.getByRole("heading", { level: 1, name: "Hearthguard" }));
    expect(painted).toContainElement(screen.getByRole("button", { name: "Sign in with Google" }));
    expect(painted).toContainElement(screen.getByRole("button", { name: "Try the demo" }));
    expect(screen.queryByRole("button", { name: "Continue as guest" })).toBeNull();
  });
  it("shows no alert without one", () => {
    renderSignIn(null);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("waits for the guest to be ready, then opens the demo camera picker (P14, P87)", async () => {
    let finish!: () => void;
    const start = () => new Promise<void>((r) => (finish = r));
    function Harness({ user }: { user: User | null }) {
      return (
        <AuthProvider value={{ user, loading: false }}>
          <MemoryRouter initialEntries={["/signin"]}>
            <Routes>
              <Route path="/signin" element={<SignIn signInGoogle={async () => {}} startDemo={start} />} />
              <Route path="/demo/cameras" element={<p>cameras</p>} />
              <Route path="/hub" element={<p>hub</p>} />
              <Route path="/" element={<p>picker</p>} />
            </Routes>
          </MemoryRouter>
        </AuthProvider>
      );
    }
    const { rerender } = render(<Harness user={null} />);
    await userEvent.click(screen.getByRole("button", { name: "Try the demo" }));
    // The guest is signed in, but the household is still being seeded: stay put.
    rerender(<Harness user={{ uid: "g1", isAnonymous: true } as User} />);
    expect(screen.queryByText("picker")).toBeNull();
    expect(screen.getByRole("button", { name: /Try the demo|Starting/ })).toBeDisabled();
    await act(async () => finish());
    expect(await screen.findByText("cameras")).toBeInTheDocument();
  });

  it("shows why the demo could not start", async () => {
    render(
      <AuthProvider value={{ user: null, loading: false }}>
        <MemoryRouter initialEntries={["/signin"]}>
          <SignIn signInGoogle={async () => {}} startDemo={async () => Promise.reject(new Error("offline"))} />
        </MemoryRouter>
      </AuthProvider>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Try the demo" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/demo/i);
  });

  it("turns sound on with the demo click, so the hub's alarms can play (P14)", async () => {
    let unlocked = 0;
    render(
      <AuthProvider value={{ user: null, loading: false }}>
        <MemoryRouter initialEntries={["/signin"]}>
          <SignIn signInGoogle={async () => {}} startDemo={async () => {}} unlockSound={() => void unlocked++} />
        </MemoryRouter>
      </AuthProvider>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Try the demo" }));
    expect(unlocked).toBe(1);
  });

  it("keeps a seed failure on screen even though the guest is already signed in (P14 review)", async () => {
    function Harness({ user }: { user: User | null }) {
      return (
        <AuthProvider value={{ user, loading: false }}>
          <MemoryRouter initialEntries={["/signin"]}>
            <Routes>
              <Route
                path="/signin"
                element={<SignIn signInGoogle={async () => {}} startDemo={() => startDemo(false, failingSeed)} unlockSound={() => {}} />}
              />
              <Route path="/" element={<p>picker</p>} />
            </Routes>
          </MemoryRouter>
        </AuthProvider>
      );
    }
    const failingSeed = {
      signIn: async () => ({ uid: "g1", isAnonymous: true }),
      signOut: async () => {},
      prepare: async () => Promise.reject(new Error("permission-denied")),
    };
    const { rerender } = render(<Harness user={null} />);
    await userEvent.click(screen.getByRole("button", { name: "Try the demo" }));
    rerender(<Harness user={{ uid: "g1", isAnonymous: true } as User} />);
    expect(await screen.findByRole("alert")).toHaveTextContent(/Couldn't start the demo/);
    expect(screen.queryByText("picker")).toBeNull();
    expect(screen.getByRole("button", { name: "Try the demo" })).toBeEnabled();
  });

  describe("after the nightly cleanup removed the guest's demo (P82)", () => {
    const EXPIRED = "Your demo has ended. Demos are cleared after 24 hours, so choose Try the demo to start a new one.";
    const fresh = { signIn: async () => ({ uid: "g2", isAnonymous: true }), signOut: async () => {}, prepare: async () => {} };
    // Earlier tests leave a demo error in the shared store, and an error hides the notice.
    beforeEach(() => clearDemoError());
    // P104: reset the shared store here, not at the end of each test, so a failure cannot leak it.
    afterEach(() => {
      clearDemoError();
      clearDemoExpired();
    });

    it("says the demo ended, calmly, next to Try the demo", async () => {
      await expireDemo("g1", { currentUid: () => null, signOut: async () => {} });
      renderSignIn(null);
      expect(screen.getByRole("status")).toHaveTextContent(EXPIRED);
      expect(screen.queryByRole("alert")).toBeNull();
      expect(screen.getByRole("button", { name: "Try the demo" })).toBeEnabled();
    });

    it("drops the notice once a new demo starts", async () => {
      await expireDemo("g1", { currentUid: () => null, signOut: async () => {} });
      render(
        <AuthProvider value={{ user: null, loading: false }}>
          <MemoryRouter initialEntries={["/signin"]}>
            <SignIn signInGoogle={async () => {}} startDemo={() => startDemo(false, fresh)} unlockSound={() => {}} />
          </MemoryRouter>
        </AuthProvider>,
      );
      expect(screen.getByRole("status")).toHaveTextContent(EXPIRED);
      await userEvent.click(screen.getByRole("button", { name: "Try the demo" }));
      expect(screen.queryByText(EXPIRED)).toBeNull();
    });

    it("a sign-in error wins over the notice", async () => {
      await expireDemo("g1", { currentUid: () => null, signOut: async () => {} });
      renderSignIn("That sign-in code has expired.");
      expect(screen.getByRole("alert")).toHaveTextContent("That sign-in code has expired.");
      expect(screen.queryByText(EXPIRED)).toBeNull();
    });

    it("review: anyone signing in ends the notice, so a later sign-out does not show it again", async () => {
      await expireDemo("g1", { currentUid: () => null, signOut: async () => {} });
      render(
        <AuthProvider value={{ user: { uid: "u1", isAnonymous: false } as User, loading: false }}>
          <MemoryRouter initialEntries={["/signin"]}>
            <Routes>
              <Route path="/signin" element={<SignIn signInGoogle={async () => {}} startDemo={async () => {}} />} />
              <Route path="/" element={<p>hub</p>} />
            </Routes>
          </MemoryRouter>
        </AuthProvider>,
      );
      expect(await screen.findByText("hub")).toBeInTheDocument();
      expect(demoExpired()).toBe(false);
    });

    it("starts each test without a leftover notice, even after a failed test (P104)", () => {
      expect(demoExpired()).toBe(false);
    });
  });
});
