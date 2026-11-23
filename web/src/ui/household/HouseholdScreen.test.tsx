import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { User } from "firebase/auth";
import { AuthProvider } from "../../auth/AuthProvider";
import { retryHousehold, useHousehold } from "../../household/useHousehold";
import type { InviteDoc, ProfileDoc } from "../../household/members";
import { HouseholdScreen } from "./HouseholdScreen";

vi.mock("../../household/useHousehold", () => ({ useHousehold: vi.fn(), retryHousehold: vi.fn() }));

const NOW = 1_000_000_000_000;
const ts = (ms: number) => ({ toMillis: () => ms }) as never;
const invite = (o: Partial<InviteDoc> = {}): InviteDoc => ({
  id: "i1", role: "secondary", createdBy: "o", createdAt: null, expiresAt: ts(NOW + 3 * 3600_000),
  usedBy: null, usedAt: null, revoked: false, ...o,
});

function setup(opts: { uid?: string; role?: "primary" | "secondary"; anonymous?: boolean; invites?: InviteDoc[]; fail?: unknown; undoMs?: number } = {}) {
  const uid = opts.uid ?? "o";
  const role = opts.role ?? "primary";
  vi.mocked(useHousehold).mockReturnValue({
    status: "ready",
    household: {
      id: "o", ownerUid: "o", myRole: role, anonymous: !!opts.anonymous,
      members: { o: "primary", s: "secondary" },
      settings: { unattendedWindowSec: 120, escalateAfterSec: 60 },
    },
  });
  const profiles: ProfileDoc[] = [{ uid: "o", displayName: "Ada" }, { uid: "s", displayName: "" }];
  const rejecting = opts.fail ? vi.fn(async () => { throw opts.fail; }) : undefined;
  const deps = {
    watchProfiles: vi.fn((_d, _h, cb) => { cb(profiles); return () => {}; }),
    watchInvites: vi.fn((_d, _h, cb) => { cb(opts.invites ?? []); return () => {}; }),
    createInvite: vi.fn(async () => ({ inviteId: "new1", expiresAt: NOW + 86_400_000 })),
    revokeInvite: vi.fn(async () => ({ ok: true as const })),
    setMemberRole: rejecting ?? vi.fn(async () => ({ ok: true as const })),
    removeMember: rejecting ?? vi.fn(async () => ({ ok: true as const })),
    updateSettings: vi.fn(async () => {}),
    toDataURL: vi.fn(async () => "data:image/png;base64,AAA"),
    navigate: vi.fn(),
    origin: "https://h.test",
    now: () => NOW,
    undoMs: opts.undoMs ?? 0,
  };
  const user = { uid, isAnonymous: !!opts.anonymous } as User;
  render(
    <AuthProvider value={{ user, loading: false }}>
      <MemoryRouter><HouseholdScreen deps={deps as never} /></MemoryRouter>
    </AuthProvider>,
  );
  return deps;
}

beforeEach(() => vi.clearAllMocks());

describe("HouseholdScreen", () => {
  it("shows roles as Primary and Backup", () => {
    setup();
    expect(screen.getByText("Primary", { selector: ".pill" })).toBeTruthy();
    expect(screen.getByText("Backup", { selector: ".pill" })).toBeTruthy();
  });

  it("groups members, backup contacts and escalation in sections", () => {
    setup();
    for (const name of ["Members", "Backup contacts", "Escalation"]) {
      expect(screen.getByRole("heading", { level: 2, name })).toBeTruthy();
    }
  });

  it("a secondary sees only the Members section", () => {
    setup({ uid: "s", role: "secondary" });
    expect(screen.getByRole("heading", { level: 2, name: "Members" })).toBeTruthy();
    expect(screen.queryByRole("heading", { level: 2, name: "Escalation" })).toBeNull();
  });

  it("owner can remove and promote others, not themself", async () => {
    const d = setup();
    expect(screen.getByText("Unnamed member")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Remove" })).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: "Make primary" })).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(d.removeMember).toHaveBeenCalledWith("o", "s"));
    await waitFor(() => expect(retryHousehold).toHaveBeenCalled());
  });

  it("invite shows a link and a QR code", async () => {
    const d = setup();
    fireEvent.click(screen.getByRole("button", { name: "Invite a backup contact" }));
    expect(await screen.findByText(/\/join\/o\/new1$/)).toBeTruthy();
    expect((await screen.findByAltText("Invite QR code")).getAttribute("src")).toContain("data:image");
    expect(d.toDataURL).toHaveBeenCalledWith("https://h.test/join/o/new1");
  });

  it("lists only open invites with hours left and revokes", async () => {
    const d = setup({ invites: [invite(), invite({ id: "u", usedBy: "x" }), invite({ id: "r", revoked: true }), invite({ id: "e", expiresAt: ts(NOW - 1) })] });
    expect(screen.getByText("Expires in 3 h")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Revoke" })).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Revoke" }));
    await waitFor(() => expect(d.revokeInvite).toHaveBeenCalledWith("o", "i1"));
  });

  it("secondary sees Leave household only", async () => {
    const d = setup({ uid: "s", role: "secondary" });
    expect(screen.queryByRole("button", { name: "Invite a backup contact" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Remove" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Leave household" }));
    await waitFor(() => expect(d.navigate).toHaveBeenCalledWith("/"));
    expect(d.removeMember).toHaveBeenCalledWith("o", "s");
    expect(retryHousehold).toHaveBeenCalled();
  });

  it("validates the escalation delay", async () => {
    const d = setup();
    const input = screen.getByLabelText("Escalate after (seconds)");
    fireEvent.change(input, { target: { value: "5" } });
    fireEvent.blur(input);
    expect(screen.getByText("Enter 15 to 600 seconds.")).toBeTruthy();
    expect(d.updateSettings).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: "90" } });
    fireEvent.blur(input);
    await waitFor(() => expect(d.updateSettings).toHaveBeenCalledWith("o", { escalateAfterSec: 90 }));
    expect(screen.queryByText("Enter 15 to 600 seconds.")).toBeNull();
  });

  it("refreshes the household once per newly joined member while open", () => {
    const d = setup();
    expect(retryHousehold).not.toHaveBeenCalled();
    const push = d.watchProfiles.mock.calls[0][2] as (p: ProfileDoc[]) => void;
    const base: ProfileDoc[] = [{ uid: "o", displayName: "Ada" }, { uid: "s", displayName: "" }];
    act(() => push([...base, { uid: "n", displayName: "Neo" }]));
    expect(retryHousehold).toHaveBeenCalledTimes(1);
    act(() => push([...base, { uid: "n", displayName: "Neo R." }]));
    expect(retryHousehold).toHaveBeenCalledTimes(1);
    act(() => push([...base, { uid: "n", displayName: "Neo" }, { uid: "m", displayName: "Mo" }]));
    expect(retryHousehold).toHaveBeenCalledTimes(2);
  });

  it("guest is asked to sign in", () => {
    setup({ anonymous: true });
    expect(screen.getByRole("heading", { level: 1, name: "Household" })).toBeTruthy();
    expect(screen.getByText("Sign in with Google to add a backup contact.")).toBeTruthy();
  });

  it("revoking the invite whose link is shown clears the link and QR", async () => {
    const d = setup({ invites: [invite({ id: "new1" })] });
    fireEvent.click(screen.getByRole("button", { name: "Invite a backup contact" }));
    expect(await screen.findByAltText("Invite QR code")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Revoke" }));
    await waitFor(() => expect(d.revokeInvite).toHaveBeenCalledWith("o", "new1"));
    await waitFor(() => expect(screen.queryByAltText("Invite QR code")).toBeNull());
    expect(screen.queryByText(/h\.test\/join/)).toBeNull();
  });

  it("blurring the delay without a change does not save", async () => {
    const d = setup();
    const input = screen.getByLabelText(/Escalate after/);
    fireEvent.focus(input);
    fireEvent.blur(input);
    await act(async () => {});
    expect(d.updateSettings).not.toHaveBeenCalled();
  });

  it("after saving, the delay input follows the household again", async () => {
    const d = setup();
    const input = screen.getByLabelText(/Escalate after/);
    fireEvent.change(input, { target: { value: "90" } });
    fireEvent.blur(input);
    await waitFor(() => expect(d.updateSettings).toHaveBeenCalledWith("o", { escalateAfterSec: 90 }));
    // The mocked household still says 60: the input shows the stored value, not a sticky draft.
    await waitFor(() => expect(input).toHaveValue(60));
  });

  it("a watcher error clears after the next successful snapshot", async () => {
    let ok: (p: ProfileDoc[]) => void = () => {};
    let fail: () => void = () => {};
    vi.mocked(useHousehold).mockReturnValue({
      status: "ready",
      household: {
        id: "o", ownerUid: "o", myRole: "primary", anonymous: false,
        members: { o: "primary" }, settings: { unattendedWindowSec: 120, escalateAfterSec: 60 },
      },
    });
    const deps = {
      watchProfiles: vi.fn((_d, _h, cb, onErr) => { ok = cb; fail = onErr; return () => {}; }),
      watchInvites: vi.fn((_d, _h, cb) => { cb([]); return () => {}; }),
      now: () => NOW,
    };
    render(
      <AuthProvider value={{ user: { uid: "o", isAnonymous: false } as User, loading: false }}>
        <MemoryRouter><HouseholdScreen deps={deps as never} /></MemoryRouter>
      </AuthProvider>,
    );
    act(() => fail());
    expect(screen.getByRole("alert")).toBeTruthy();
    act(() => ok([{ uid: "o", displayName: "Ada" }]));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("says when there are no open invites", () => {
    setup();
    expect(screen.getByText("No open invites.")).toBeTruthy();
  });

  it("shows an inline alert when an action fails", async () => {
    setup({ fail: { code: "functions/unavailable" } });
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    expect((await screen.findByRole("alert")).textContent).toContain("offline");
    expect(screen.getByRole("button", { name: "Remove" })).toBeTruthy();
  });

  describe("undo (P43)", () => {
    afterEach(() => vi.useRealTimers());
    it("Remove waits 8 s with an Undo before it writes", () => {
      vi.useFakeTimers();
      const d = setup({ undoMs: 8000, invites: [] });
      setProfileName(d, "s", "Dana");
      fireEvent.click(screen.getByRole("button", { name: "Remove" }));
      expect(screen.getByRole("status").textContent).toContain("Removed Dana.");
      expect(screen.queryByText("Dana")).toBeNull();
      act(() => vi.advanceTimersByTime(7999));
      expect(d.removeMember).not.toHaveBeenCalled();
      act(() => vi.advanceTimersByTime(1));
      expect(d.removeMember).toHaveBeenCalledWith("o", "s");
    });
    it("Undo keeps the member", () => {
      vi.useFakeTimers();
      const d = setup({ undoMs: 8000 });
      setProfileName(d, "s", "Dana");
      fireEvent.click(screen.getByRole("button", { name: "Remove" }));
      fireEvent.click(screen.getByRole("button", { name: "Undo" }));
      act(() => vi.advanceTimersByTime(20_000));
      expect(d.removeMember).not.toHaveBeenCalled();
      expect(screen.getByText("Dana")).toBeTruthy();
    });
    it("Revoke waits with an Undo too", () => {
      vi.useFakeTimers();
      const d = setup({ undoMs: 8000, invites: [invite()] });
      fireEvent.click(screen.getByRole("button", { name: "Revoke" }));
      expect(screen.getByRole("status").textContent).toContain("Revoked the invite.");
      expect(screen.queryByText("Expires in 3 h")).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: "Undo" }));
      act(() => vi.advanceTimersByTime(20_000));
      expect(d.revokeInvite).not.toHaveBeenCalled();
      expect(screen.getByText("Expires in 3 h")).toBeTruthy();
    });
  });

  it("the escalation delay input is numeric with a name, no autofill (P43)", () => {
    setup();
    const input = screen.getByLabelText("Escalate after (seconds)");
    expect(input.getAttribute("name")).toBe("escalateAfterSec");
    expect(input.getAttribute("inputmode")).toBe("numeric");
    expect(input.getAttribute("autocomplete")).toBe("off");
  });
});

function setProfileName(d: ReturnType<typeof setup>, uid: string, name: string) {
  const push = d.watchProfiles.mock.calls[0][2] as (p: ProfileDoc[]) => void;
  act(() => push([{ uid: "o", displayName: "Ada" }, { uid, displayName: name }]));
}
