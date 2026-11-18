import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { User } from "firebase/auth";
import { AuthProvider } from "../../auth/AuthProvider";
import { MEMBER_ERROR_TEXT } from "../../household/members";
import { retryHousehold } from "../../household/useHousehold";
import { JoinScreen } from "./JoinScreen";

vi.mock("../../household/useHousehold", () => ({ useHousehold: vi.fn(), retryHousehold: vi.fn() }));

const err = (code: string) => ({ code: "functions/failed-precondition", details: { code } });

function setup(opts: { anonymous?: boolean; preview?: unknown; accept?: unknown } = {}) {
  const preview = vi.fn(async () => opts.preview ?? { state: "open", ownerName: "Ada" });
  const accept = (opts.accept as ReturnType<typeof vi.fn>) ?? vi.fn(async () => ({ hid: "o", role: "secondary" }));
  const navigate = vi.fn();
  const user = { uid: "u2", isAnonymous: !!opts.anonymous } as User;
  render(
    <AuthProvider value={{ user, loading: false }}>
      <MemoryRouter initialEntries={["/join/o/abc"]}>
        <Routes>
          <Route path="/join/:hid/:inviteId" element={<JoinScreen deps={{ preview: preview as never, accept: accept as never, navigate }} />} />
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  );
  return { preview, accept, navigate };
}

beforeEach(() => vi.clearAllMocks());

describe("JoinScreen", () => {
  it("asks an anonymous user to sign in without previewing", () => {
    const { preview } = setup({ anonymous: true });
    expect(screen.getByText("Sign in with Google to accept")).toBeTruthy();
    expect(screen.getByRole("link", { name: /sign in/i }).getAttribute("href")).toBe("/signin?next=%2Fjoin%2Fo%2Fabc");
    expect(preview).not.toHaveBeenCalled();
  });

  it("offers an open invite", async () => {
    setup();
    expect(await screen.findByText("Join Ada's household as a backup contact? You'll get an alert if nobody responds to a critical alarm.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Accept" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Not now" })).toBeTruthy();
  });

  it("accepts, refreshes the household and goes to alerts", async () => {
    const { accept, navigate } = setup();
    fireEvent.click(await screen.findByRole("button", { name: "Accept" }));
    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/alerts"));
    expect(accept).toHaveBeenCalledWith("o", "abc");
    expect(retryHousehold).toHaveBeenCalled();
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
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("says when it is the user's own household", async () => {
    setup({ accept: vi.fn(async () => Promise.reject(err("is-owner"))) });
    fireEvent.click(await screen.findByRole("button", { name: "Accept" }));
    expect(await screen.findByText("This is your own household.")).toBeTruthy();
  });

  it("links to the household page when in another household", async () => {
    setup({ accept: vi.fn(async () => Promise.reject(err("in-another-household"))) });
    fireEvent.click(await screen.findByRole("button", { name: "Accept" }));
    expect(await screen.findByText(MEMBER_ERROR_TEXT["in-another-household"])).toBeTruthy();
    expect(screen.getByRole("link", { name: /household/i }).getAttribute("href")).toBe("/household");
  });

  it("goes home on Not now", async () => {
    const { navigate } = setup();
    fireEvent.click(await screen.findByRole("button", { name: "Not now" }));
    expect(navigate).toHaveBeenCalledWith("/");
  });
});
