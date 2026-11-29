import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router";
import type { User } from "firebase/auth";

vi.mock("./firebase/app", () => ({ auth: {}, db: {} }));
vi.mock("firebase/auth", () => ({
  GoogleAuthProvider: class {},
  signInWithPopup: vi.fn(),
  signInAnonymously: vi.fn(),
  signOut: vi.fn(async () => undefined),
  onAuthStateChanged: vi.fn(() => () => undefined),
}));
vi.mock("./demo/seed", () => ({ seedDemo: vi.fn(async () => {}), applyDemoSelection: vi.fn(async () => {}), currentDemoSelection: vi.fn(async () => null) }));
vi.mock("./household/household", async (orig) => ({ ...(await orig<object>()), ensureHousehold: vi.fn(async () => ({})) }));
vi.mock("./household/useHousehold", () => ({ useHousehold: vi.fn(), retryHousehold: vi.fn() }));
// The hub's own behaviour is covered in ui/hub; here it only needs to be a routable page.
vi.mock("./ui/hub/HubScreen", () => ({ HubScreen: () => <h1>Hub</h1> }));
// Likewise the alerts feed (ui/alerts); it would reach for Firebase messaging.
vi.mock("./ui/alerts/AlertsScreen", () => ({ AlertsScreen: () => <h1>Alerts</h1> }));
vi.mock("./ui/alerts/AlertDetail", () => ({ AlertDetail: () => <h1>Alert</h1> }));
// A role-less screen for the logo tests (P89); its own behaviour is covered in ui/household.
vi.mock("./ui/household/HouseholdScreen", () => ({ HouseholdScreen: () => <h1>Household</h1> }));

import { signInAnonymously, signInWithPopup, signOut } from "firebase/auth";
import { applyDemoSelection, seedDemo } from "./demo/seed";
import { retryHousehold, useHousehold, type HouseholdState } from "./household/useHousehold";
import { AuthProvider } from "./auth/AuthProvider";
import { AppRoutes } from "./App";
import { DEFAULT_SETTINGS } from "./rules/model";

const ready: HouseholdState = {
  status: "ready",
  household: { id: "u1", myRole: "primary", ownerUid: "u1", members: { u1: "primary" }, anonymous: false, settings: DEFAULT_SETTINGS },
};
const user = (uid = "u1", isAnonymous = false) => ({ uid, isAnonymous, displayName: "Ada" }) as User;

function LocationProbe() {
  const { pathname, search } = useLocation();
  return <output data-testid="loc">{pathname + search}</output>;
}

function tree(path: string, auth: { user: User | null; loading: boolean }) {
  return (
    <AuthProvider value={auth}>
      <MemoryRouter initialEntries={[path]}>
        <AppRoutes />
        <LocationProbe />
      </MemoryRouter>
    </AuthProvider>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  vi.mocked(useHousehold).mockReturnValue(ready);
});

describe("routing", () => {
  it("sends a signed-out visitor to sign-in", () => {
    render(tree("/hub", { user: null, loading: false }));
    expect(screen.getByRole("button", { name: "Sign in with Google" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try the demo" })).toBeInTheDocument();
  });

  it("the header offers a skip link to the main content and keeps the brand untranslated", () => {
    render(tree("/", { user: user(), loading: false }));
    const skip = screen.getByRole("link", { name: "Skip to content" });
    expect(skip).toHaveAttribute("href", "#main");
    expect(document.getElementById("main")?.tagName).toBe("MAIN");
    expect(screen.getByRole("link", { name: "Hearthguard" })).toHaveAttribute("translate", "no");
  });

  it("waits for auth before redirecting, then keeps the deep link", () => {
    const { rerender } = render(tree("/node", { user: null, loading: true }));
    expect(screen.queryByRole("button", { name: "Sign in with Google" })).not.toBeInTheDocument();
    rerender(tree("/node", { user: user(), loading: false }));
    expect(screen.getByRole("heading", { level: 1, name: "Use this phone as a camera" })).toBeInTheDocument();
  });

  it.each([
    ["Hub", "hub", "Hub"],
    ["Camera", "node", "Use this phone as a camera"],
    ["Alerts", "alerts", "Alerts"],
  ])("mode picker opens %s and remembers it", async (label, mode, heading) => {
    render(tree("/", { user: user(), loading: false }));
    await userEvent.click(screen.getByRole("link", { name: new RegExp(label) }));
    expect(screen.getByRole("heading", { level: 1, name: heading })).toBeInTheDocument();
    expect(localStorage.getItem("hearthguard.lastMode")).toBe(mode);
  });

  it("sends an unknown path to the mode picker", () => {
    render(tree("/nope", { user: user(), loading: false }));
    expect(screen.getAllByRole("link", { name: /Hub|Camera|Alerts/ })).toHaveLength(3);
  });

  it("marks the last used mode", () => {
    localStorage.setItem("hearthguard.lastMode", "alerts");
    render(tree("/", { user: user(), loading: false }));
    expect(screen.getByRole("link", { name: /Alerts/ })).toHaveTextContent("Last used on this device");
  });
});

describe("logo goes home (P89)", () => {
  const logo = () => screen.getByRole("link", { name: "Hearthguard" });

  it.each([
    ["hub", "/hub"],
    ["node", "/node"],
    ["alerts", "/alerts"],
  ])("on a %s device the logo goes to %s", (mode, href) => {
    localStorage.setItem("hearthguard.lastMode", mode);
    render(tree("/household", { user: user(), loading: false }));
    expect(logo()).toHaveAttribute("href", href);
  });

  it("with no saved mode the logo goes to the picker", () => {
    render(tree("/household", { user: user(), loading: false }));
    expect(logo()).toHaveAttribute("href", "/");
  });

  it("on the picker the logo goes to the saved mode, else stays on the picker", () => {
    const { unmount } = render(tree("/", { user: user(), loading: false }));
    expect(logo()).toHaveAttribute("href", "/");
    unmount();
    localStorage.setItem("hearthguard.lastMode", "alerts");
    render(tree("/", { user: user(), loading: false }));
    expect(logo()).toHaveAttribute("href", "/alerts");
  });

  it("an alert opened from a push goes back to the alerts list but does not change the device's role", () => {
    localStorage.setItem("hearthguard.lastMode", "hub");
    render(tree("/alerts/h1/e1", { user: user(), loading: false }));
    expect(logo()).toHaveAttribute("href", "/alerts");
    expect(localStorage.getItem("hearthguard.lastMode")).toBe("hub");
  });

  it("a hub laptop that follows a push to the alerts list stays the hub (final review I1)", async () => {
    localStorage.setItem("hearthguard.lastMode", "hub");
    render(tree("/alerts", { user: user(), loading: false }));
    expect(localStorage.getItem("hearthguard.lastMode")).toBe("hub");
    await userEvent.click(screen.getByRole("button", { name: "Menu" }));
    expect(screen.getByRole("group", { name: "This device" })).toHaveTextContent("Hub");
  });

  it("opening the alerts list directly remembers it", () => {
    render(tree("/alerts", { user: user(), loading: false }));
    expect(localStorage.getItem("hearthguard.lastMode")).toBe("alerts");
  });

  it("opening the hub directly remembers it", () => {
    render(tree("/hub", { user: user(), loading: false }));
    expect(logo()).toHaveAttribute("href", "/hub");
    expect(localStorage.getItem("hearthguard.lastMode")).toBe("hub");
  });
});

describe("storage blocked", () => {
  it("still shows and opens the mode picker", async () => {
    const get = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError");
    });
    const set = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError");
    });
    try {
      render(tree("/", { user: user(), loading: false }));
      expect(screen.getAllByRole("link", { name: /Hub|Camera|Alerts/ })).toHaveLength(3);
      await userEvent.click(screen.getByRole("link", { name: /Hub/ }));
      expect(screen.getByRole("heading", { level: 1, name: "Hub" })).toBeInTheDocument();
      expect(set).toHaveBeenCalled();
    } finally {
      get.mockRestore();
      set.mockRestore();
    }
  });
});

describe("sign-in", () => {
  it("shows an error when the Google popup is closed and re-enables the button", async () => {
    vi.mocked(signInWithPopup).mockRejectedValue({ code: "auth/popup-closed-by-user", message: "closed" });
    render(tree("/signin", { user: null, loading: false }));
    const button = screen.getByRole("button", { name: "Sign in with Google" });
    await userEvent.click(button);
    expect(await screen.findByRole("alert")).toHaveTextContent(/closed/i);
    expect(button).toBeEnabled();
  });
});

describe("sign-in return", () => {
  it("returns to the camera-node link with its query after Google sign-in", async () => {
    vi.mocked(signInWithPopup).mockResolvedValue({} as never);
    const { rerender } = render(tree("/node?x=1", { user: null, loading: false }));
    await userEvent.click(screen.getByRole("button", { name: "Sign in with Google" }));
    expect(signInWithPopup).toHaveBeenCalled();
    rerender(tree("/node?x=1", { user: user(), loading: false }));
    expect(screen.getByRole("heading", { level: 1, name: "Use this phone as a camera" })).toBeInTheDocument();
    expect(screen.getByTestId("loc")).toHaveTextContent("/node?x=1");
  });

  it("Try the demo signs in a guest and opens the camera picker, which seeds nothing yet (P14, P87)", async () => {
    vi.mocked(signInAnonymously).mockResolvedValue({ user: { uid: "g1", isAnonymous: true } } as never);
    const { rerender } = render(tree("/alerts/h1/e1", { user: null, loading: false }));
    await userEvent.click(screen.getByRole("button", { name: "Try the demo" }));
    expect(signInAnonymously).toHaveBeenCalled();
    rerender(tree("/alerts/h1/e1", { user: user("g1", true), loading: false }));
    expect(await screen.findByRole("heading", { level: 1, name: "Pick what the demo watches" })).toBeInTheDocument();
    expect(screen.getByTestId("loc")).toHaveTextContent("/demo/cameras");
    expect(seedDemo).not.toHaveBeenCalled();
    expect(applyDemoSelection).not.toHaveBeenCalled();
  });

  it("ignores an external return target", () => {
    render(tree("/signin?next=%2F%2Fevil.com", { user: user(), loading: false }));
    expect(screen.getByTestId("loc").textContent).toBe("/");
  });

  it("explains a blocked popup and re-enables the button", async () => {
    vi.mocked(signInWithPopup).mockRejectedValue({ code: "auth/popup-blocked", message: "blocked" });
    render(tree("/signin", { user: null, loading: false }));
    const button = screen.getByRole("button", { name: "Sign in with Google" });
    await userEvent.click(button);
    expect(await screen.findByRole("alert")).toHaveTextContent(/blocked the sign-in window/);
    expect(button).toBeEnabled();
  });
});

describe("header", () => {
  it("shows a household error in plain words with Retry", async () => {
    vi.mocked(useHousehold).mockReturnValue({ status: "error", kind: "denied", message: "x" });
    render(tree("/hub", { user: user(), loading: false }));
    expect(
      screen.getByText("This device couldn't be verified. Reload the page, or try another browser."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Household error/)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(retryHousehold).toHaveBeenCalledTimes(1);
  });

  it("reports a failed sign-out, keeps the user, and clears it on the next try", async () => {
    vi.mocked(signOut).mockRejectedValueOnce(new Error("offline"));
    render(tree("/hub", { user: user(), loading: false }));
    await userEvent.click(screen.getByRole("button", { name: "Menu" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Sign out" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Couldn't sign out. Check your connection and try again.");
    // A banner under the header, not squeezed into its flex row.
    expect(screen.getByRole("banner")).not.toContainElement(alert);
    await userEvent.click(screen.getByRole("button", { name: "Menu" }));
    expect(screen.getByRole("menu", { name: "Menu" })).toHaveTextContent("Ada");
    await userEvent.keyboard("{Escape}");
    await userEvent.click(screen.getByRole("button", { name: "Menu" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Sign out" }));
    expect(signOut).toHaveBeenCalledTimes(2);
    expect(screen.queryByText(/Couldn't sign out/)).not.toBeInTheDocument();
  });

  it("a guest's menu: Account (who, Sign out, no Household), then This device naming the role (P78, P89)", async () => {
    render(tree("/alerts", { user: user("g1", true), loading: false }));
    const account = screen.getByRole("button", { name: "Menu" });
    await userEvent.click(account);
    const acct = screen.getByRole("group", { name: "Account" });
    expect(acct).toHaveTextContent("Signed in as Guest");
    expect(within(acct).getByRole("menuitem", { name: "Sign out" })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: "Household" })).toBeNull();
    const device = screen.getByRole("group", { name: "This device" });
    expect(device).toHaveTextContent("Alerts");
    expect(within(device).getByRole("menuitem", { name: "Change what this device is" })).toHaveAttribute("href", "/");
  });

  it("on the hub, changing the device's role warns that it stops watching (P89)", async () => {
    render(tree("/hub", { user: user(), loading: false }));
    await userEvent.click(screen.getByRole("button", { name: "Menu" }));
    expect(screen.getByRole("menuitem", { name: "Change what this device is" })).toHaveAccessibleDescription(
      "Stops watching on this laptop",
    );
  });

  it("off the hub there is no stop-watching warning (P89)", async () => {
    render(tree("/alerts", { user: user(), loading: false }));
    await userEvent.click(screen.getByRole("button", { name: "Menu" }));
    expect(screen.getByRole("menuitem", { name: "Change what this device is" })).not.toHaveAccessibleDescription();
  });

  it("on the picker, This device shows the saved role, or that none is chosen, and no change link (P89)", async () => {
    const { unmount } = render(tree("/", { user: user(), loading: false }));
    await userEvent.click(screen.getByRole("button", { name: "Menu" }));
    expect(screen.getByRole("group", { name: "This device" })).toHaveTextContent("Not chosen yet");
    expect(screen.queryByRole("menuitem", { name: "Change what this device is" })).toBeNull();
    unmount();
    localStorage.setItem("hearthguard.lastMode", "node");
    render(tree("/", { user: user(), loading: false }));
    await userEvent.click(screen.getByRole("button", { name: "Menu" }));
    expect(screen.getByRole("group", { name: "This device" })).toHaveTextContent("Camera");
  });

  it("a Google user's account menu has Household (P78)", async () => {
    render(tree("/alerts", { user: user(), loading: false }));
    await userEvent.click(screen.getByRole("button", { name: "Menu" }));
    expect(screen.getByRole("menuitem", { name: "Household" })).toBeInTheDocument();
  });

  it("no household pill once the household is ready (P78)", () => {
    render(tree("/alerts", { user: user(), loading: false }));
    expect(screen.queryByText("Household ready")).toBeNull();
  });

  it("shows the Hearthguard mark and an icon card per mode", () => {
    render(tree("/", { user: user(), loading: false }));
    expect(screen.getByRole("link", { name: "Hearthguard" }).querySelector("svg")).not.toBeNull();
    const cards = screen.getAllByRole("link", { name: /Hub|Camera|Alerts/ }).filter((a) => a.classList.contains("mode-card"));
    expect(cards).toHaveLength(3);
    cards.forEach((c) => expect(c.querySelector("svg")).not.toBeNull());
  });

  it("labels a guest", async () => {
    render(tree("/hub", { user: user("g1", true), loading: false }));
    await userEvent.click(screen.getByRole("button", { name: "Menu" }));
    expect(screen.getByText("Guest")).toBeInTheDocument();
  });

  it("loads the new user's household after an account switch", () => {
    const { rerender } = render(tree("/hub", { user: user("u1"), loading: false }));
    rerender(tree("/hub", { user: user("u2"), loading: false }));
    expect(vi.mocked(useHousehold).mock.lastCall?.[0]?.uid).toBe("u2");
  });
});

describe("Theme in the header menu (P90)", () => {
  beforeEach(() => {
    document.documentElement.removeAttribute("data-theme");
    document.documentElement.style.colorScheme = "";
  });

  it.each(["/hub", "/alerts", "/household"])("%s offers System, Light and Dark, System first chosen", async (path) => {
    render(tree(path, { user: user(), loading: false }));
    await userEvent.click(screen.getByRole("button", { name: "Menu" }));
    const group = screen.getByRole("group", { name: "Theme" });
    const items = within(group).getAllByRole("menuitemradio");
    expect(items).toHaveLength(3);
    ["System", "Light", "Dark"].forEach((name, i) => expect(items[i]).toHaveAccessibleName(name));
    expect(within(group).getByRole("menuitemradio", { name: "System" })).toHaveAttribute("aria-checked", "true");
  });

  it("choosing Light saves it, applies it and checks it", async () => {
    render(tree("/hub", { user: user(), loading: false }));
    await userEvent.click(screen.getByRole("button", { name: "Menu" }));
    await userEvent.click(screen.getByRole("menuitemradio", { name: "Light" }));
    expect(localStorage.getItem("hearthguard.theme")).toBe("light");
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(screen.getByRole("menuitemradio", { name: "Light" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("menuitemradio", { name: "System" })).toHaveAttribute("aria-checked", "false");
  });
});
