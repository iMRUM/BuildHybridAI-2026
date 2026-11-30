import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { User } from "firebase/auth";
import { AuthProvider } from "../../auth/AuthProvider";
import { MEMBER_ERROR_TEXT } from "../../household/members";
import { retryHousehold } from "../../household/useHousehold";
import { JoinScreen } from "./JoinScreen";

vi.mock("../uiSounds", async (orig) => ({ ...(await orig<typeof import("../uiSounds")>()), playUiSound: vi.fn() }));
import { playUiSound } from "../uiSounds";
vi.mock("../../household/useHousehold", () => ({ useHousehold: vi.fn(), retryHousehold: vi.fn() }));

const err = (code: string) => ({ code: "functions/failed-precondition", details: { code } });

function setup(opts: { anonymous?: boolean; preview?: unknown; accept?: unknown; signInWithGoogle?: unknown } = {}) {
  const preview = vi.fn(async () => opts.preview ?? { state: "open", ownerName: "Ada" });
  const accept = (opts.accept as ReturnType<typeof vi.fn>) ?? vi.fn(async () => ({ hid: "o", role: "secondary" }));
  const navigate = vi.fn();
  const signInWithGoogle = (opts.signInWithGoogle as ReturnType<typeof vi.fn>) ?? vi.fn(async () => ({}));
  const user = { uid: "u2", isAnonymous: !!opts.anonymous } as User;
  render(
    <AuthProvider value={{ user, loading: false }}>
      <MemoryRouter initialEntries={["/join/o/abc"]}>
        <Routes>
          <Route path="/join/:hid/:inviteId" element={<JoinScreen deps={{ preview: preview as never, accept: accept as never, navigate, signInWithGoogle: signInWithGoogle as never }} />} />
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  );
  return { preview, accept, navigate, signInWithGoogle };
}

beforeEach(() => vi.clearAllMocks());

describe("JoinScreen", () => {
  it("asks an anonymous user to sign in without previewing", () => {
    const { preview } = setup({ anonymous: true });
    expect(screen.getByRole("heading", { level: 1, name: "You're invited as a backup contact" })).toBeTruthy();
    expect(screen.getByText(/backup contact/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Sign in with Google to accept" })).toBeTruthy();
    expect(document.querySelector(".painted")).not.toBeNull();
    expect(preview).not.toHaveBeenCalled();
  });

  it("signs a guest in with Google in place instead of bouncing through /signin", async () => {
    const { signInWithGoogle, navigate } = setup({ anonymous: true });
    fireEvent.click(screen.getByRole("button", { name: "Sign in with Google to accept" }));
    await waitFor(() => expect(signInWithGoogle).toHaveBeenCalledTimes(1));
    expect(navigate).not.toHaveBeenCalled();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("shows an inline sentence when the guest's Google sign-in fails", async () => {
    setup({ anonymous: true, signInWithGoogle: vi.fn(async () => Promise.reject({ code: "auth/popup-closed-by-user" })) });
    fireEvent.click(screen.getByRole("button", { name: "Sign in with Google to accept" }));
    expect((await screen.findByRole("alert")).textContent).toBe("The sign-in window was closed before finishing.");
    expect((screen.getByRole("button", { name: "Sign in with Google to accept" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("suggests Incognito, not the hub QR, when the popup closes without signing in (P54)", async () => {
    setup({ anonymous: true, signInWithGoogle: vi.fn(async () => Promise.reject({ code: "auth/popup-closed-by-user" })) });
    fireEvent.click(screen.getByRole("button", { name: "Sign in with Google to accept" }));
    expect(await screen.findByText(/Open this page in an Incognito tab\./)).toBeTruthy();
    expect(screen.queryByText(/pairing QR/)).toBeNull();
  });

  it("offers an open invite", async () => {
    setup();
    expect(await screen.findByRole("heading", { level: 1, name: "Be Ada's backup contact?" })).toBeTruthy();
    expect(screen.getByText("As a backup contact, you'll get an alert if nobody responds to a critical alarm.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Accept" }).className).toContain("primary");
    expect(screen.getByRole("button", { name: "Not now" })).toBeTruthy();
  });

  it("accepts, refreshes the household and goes to alerts", async () => {
    const { accept, navigate } = setup();
    fireEvent.click(await screen.findByRole("button", { name: "Accept" }));
    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/alerts"));
    expect(accept).toHaveBeenCalledWith("o", "abc");
    expect(retryHousehold).toHaveBeenCalled();
    expect(playUiSound).toHaveBeenCalledWith("phone-joined");
  });

  it("the invite card shows the drawn art (P43)", async () => {
    const { container } = (setup(), { container: document.body });
    await screen.findByRole("heading", { level: 1, name: "Be Ada's backup contact?" });
    expect(container.querySelector('.join svg[viewBox="0 0 160 120"]')).not.toBeNull();
  });

  it("shows the expired sentence without Accept", async () => {
    setup({ preview: { state: "expired", ownerName: "Ada" } });
    expect(await screen.findByText(MEMBER_ERROR_TEXT["invite-expired"])).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Accept" })).toBeNull();
  });

  it("maps a missing invite", async () => {
    setup({ preview: { state: "missing", ownerName: "" } });
    expect(await screen.findByText(MEMBER_ERROR_TEXT["invite-missing"])).toBeTruthy();
  });

  it("treats already-member as success", async () => {
    const { navigate } = setup({ accept: vi.fn(async () => Promise.reject(err("already-member"))) });
    fireEvent.click(await screen.findByRole("button", { name: "Accept" }));
    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/alerts"));
    expect(retryHousehold).toHaveBeenCalled();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("says when it is the user's own household", async () => {
    setup({ accept: vi.fn(async () => Promise.reject(err("is-owner"))) });
    fireEvent.click(await screen.findByRole("button", { name: "Accept" }));
    expect(await screen.findByText("This is your own invite.")).toBeTruthy();
  });

  it("links to the household page when in another household", async () => {
    setup({ accept: vi.fn(async () => Promise.reject(err("in-another-household"))) });
    fireEvent.click(await screen.findByRole("button", { name: "Accept" }));
    expect(await screen.findByText(MEMBER_ERROR_TEXT["in-another-household"])).toBeTruthy();
    expect(screen.getByRole("link", { name: "Go to People" }).getAttribute("href")).toBe("/household");
  });

  it("keeps the invite open and retryable after an offline accept", async () => {
    const accept = vi.fn().mockRejectedValueOnce({ code: "functions/unavailable" }).mockResolvedValueOnce({ hid: "o", role: "secondary" });
    const { navigate } = setup({ accept });
    fireEvent.click(await screen.findByRole("button", { name: "Accept" }));
    expect((await screen.findByRole("alert")).textContent).toBe(MEMBER_ERROR_TEXT.offline);
    expect(screen.getByRole("heading", { name: "Be Ada's backup contact?" })).toBeTruthy();
    const again = screen.getByRole("button", { name: "Accept" }) as HTMLButtonElement;
    expect(again.disabled).toBe(false);
    fireEvent.click(again);
    await waitFor(() => expect(accept).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/alerts"));
  });

  it("offers Try again when the preview fails", async () => {
    const preview = vi.fn().mockRejectedValueOnce(err("other")).mockResolvedValueOnce({ state: "open", ownerName: "Ada" });
    const navigate = vi.fn();
    render(
      <AuthProvider value={{ user: { uid: "u2", isAnonymous: false } as User, loading: false }}>
        <MemoryRouter initialEntries={["/join/o/abc"]}>
          <Routes>
            <Route path="/join/:hid/:inviteId" element={<JoinScreen deps={{ preview: preview as never, navigate }} />} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>,
    );
    expect(await screen.findByText(MEMBER_ERROR_TEXT.other)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("button", { name: "Accept" })).toBeTruthy();
    expect(preview).toHaveBeenCalledTimes(2);
  });

  it("disables both buttons while accept is pending", async () => {
    setup({ accept: vi.fn(() => new Promise(() => {})) });
    fireEvent.click(await screen.findByRole("button", { name: "Accept" }));
    expect((screen.getByRole("button", { name: "Accept" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Not now" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("calls accept once on a double click", async () => {
    const { accept } = setup({ accept: vi.fn(() => new Promise(() => {})) });
    const btn = await screen.findByRole("button", { name: "Accept" });
    fireEvent.click(btn);
    fireEvent.click(btn);
    expect(accept).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["used", "invite-used"],
    ["revoked", "invite-revoked"],
  ] as const)("maps a %s invite", async (state, key) => {
    setup({ preview: { state, ownerName: "Ada" } });
    expect(await screen.findByText(MEMBER_ERROR_TEXT[key])).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Accept" })).toBeNull();
  });

  it("sends a member reopening their used invite to alerts", async () => {
    const { navigate, accept } = setup({ preview: { state: "member", ownerName: "Ada" } });
    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/alerts"));
    expect(retryHousehold).toHaveBeenCalledTimes(1);
    expect(accept).not.toHaveBeenCalled();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("tells the owner it is their own household, without Accept", async () => {
    const { navigate } = setup({ preview: { state: "owner", ownerName: "Ada" } });
    expect((await screen.findByRole("alert")).textContent).toBe("This is your own invite.");
    expect(screen.queryByRole("button", { name: "Accept" })).toBeNull();
    expect(screen.queryByText(/Join Ada's household/)).toBeNull();
    expect(navigate).not.toHaveBeenCalled();
  });

  it("goes home on Not now", async () => {
    const { navigate } = setup();
    fireEvent.click(await screen.findByRole("button", { name: "Not now" }));
    expect(navigate).toHaveBeenCalledWith("/");
  });
});
