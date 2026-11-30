import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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

function setup(opts: { uid?: string; role?: "primary" | "secondary"; anonymous?: boolean; invites?: InviteDoc[]; fail?: unknown; undoMs?: number; escalateAfterSec?: number; emailAlerts?: boolean; email?: string | null; saveFail?: boolean; testEmail?: () => Promise<void> } = {}) {
  const uid = opts.uid ?? "o";
  const role = opts.role ?? "primary";
  vi.mocked(useHousehold).mockReturnValue({
    status: "ready",
    household: {
      id: "o", ownerUid: "o", myRole: role, anonymous: !!opts.anonymous,
      members: { o: "primary", s: "secondary" },
      settings: { unattendedWindowSec: 120, escalateAfterSec: opts.escalateAfterSec ?? 60 },
    },
  });
  const profiles: ProfileDoc[] = [
    { uid: "o", displayName: "Ada", emailAlerts: !!opts.emailAlerts },
    { uid: "s", displayName: "", emailAlerts: !!opts.emailAlerts },
  ];
  const rejecting = opts.fail ? vi.fn(async () => { throw opts.fail; }) : undefined;
  const deps = {
    watchProfiles: vi.fn((_d, _h, cb) => { cb(profiles); return () => {}; }),
    watchInvites: vi.fn((_d, _h, cb) => { cb(opts.invites ?? []); return () => {}; }),
    createInvite: vi.fn(async () => ({ inviteId: "new1", expiresAt: NOW + 86_400_000 })),
    revokeInvite: vi.fn(async () => ({ ok: true as const })),
    setMemberRole: rejecting ?? vi.fn(async () => ({ ok: true as const })),
    removeMember: rejecting ?? vi.fn(async () => ({ ok: true as const })),
    updateSettings: vi.fn(async () => {}),
    setEmailAlerts: opts.saveFail ? vi.fn(async () => { throw new Error("offline"); }) : vi.fn(async () => {}),
    sendTestEmail: vi.fn(opts.testEmail ?? (async () => {})),
    toDataURL: vi.fn(async () => "data:image/png;base64,AAA"),
    navigate: vi.fn(),
    origin: "https://h.test",
    now: () => NOW,
    undoMs: opts.undoMs ?? 0,
  };
  const email = opts.email === undefined ? `${uid}-person@example.com` : opts.email;
  const user = { uid, isAnonymous: !!opts.anonymous, email } as User;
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

  it("owner can remove and promote others, not themself, from each row's ⋯ (P78)", async () => {
    const d = setup();
    expect(screen.getByText("Unnamed member")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: /^Options for / })).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "Options for Ada" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Remove" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Options for Unnamed member" }));
    expect(screen.getByRole("menuitem", { name: "Make primary" })).toBeTruthy();
    fireEvent.click(screen.getByRole("menuitem", { name: "Remove" }));
    await waitFor(() => expect(d.removeMember).toHaveBeenCalledWith("o", "s"));
    await waitFor(() => expect(retryHousehold).toHaveBeenCalled());
  });

  it("invite shows a QR code and Copy link, never the raw link (P78)", async () => {
    const d = setup();
    fireEvent.click(screen.getByRole("button", { name: "Invite a backup contact" }));
    expect((await screen.findByAltText("Invite QR code")).getAttribute("src")).toContain("data:image");
    expect(screen.getByRole("button", { name: "Copy link" })).toBeTruthy();
    expect(screen.queryByText(/\/join\/o\/new1$/)).toBeNull();
    expect(d.toDataURL).toHaveBeenCalledWith("https://h.test/join/o/new1");
  });

  it("a failed copy shows the link to copy by hand (final review I1)", async () => {
    const before = Object.getOwnPropertyDescriptor(navigator, "clipboard");
    Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true });
    try {
      setup();
      fireEvent.click(screen.getByRole("button", { name: "Invite a backup contact" }));
      fireEvent.click(await screen.findByRole("button", { name: "Copy link" }));
      expect(await screen.findByRole("textbox", { name: "Invite link" })).toHaveValue("https://h.test/join/o/new1");
    } finally {
      if (before) Object.defineProperty(navigator, "clipboard", before);
      else delete (navigator as { clipboard?: unknown }).clipboard;
    }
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
    expect(screen.queryByRole("button", { name: /^Options for / })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Leave household" }));
    await waitFor(() => expect(d.navigate).toHaveBeenCalledWith("/"));
    expect(d.removeMember).toHaveBeenCalledWith("o", "s");
    expect(retryHousehold).toHaveBeenCalled();
  });

  it("Call the backup after: four plain choices; picking one saves it (P78)", async () => {
    const d = setup();
    const group = screen.getByRole("radiogroup", { name: "Call the backup after" });
    expect(within(group).getAllByRole("radio").map((r) => r.closest("label")!.textContent!.trim())).toEqual(["30 s", "1 min", "2 min", "5 min"]);
    expect(within(group).getByRole("radio", { name: "1 min" })).toBeChecked();
    fireEvent.click(within(group).getByRole("radio", { name: "2 min" }));
    await waitFor(() => expect(d.updateSettings).toHaveBeenCalledWith("o", { escalateAfterSec: 120 }));
  });

  it("a stored delay outside the four shows as a fifth choice, unchanged (P78)", async () => {
    const d = setup({ escalateAfterSec: 45 });
    const group = screen.getByRole("radiogroup", { name: "Call the backup after" });
    expect(within(group).getByRole("radio", { name: "45 s" })).toBeChecked();
    await act(async () => {});
    expect(d.updateSettings).not.toHaveBeenCalled();
  });

  it("refreshes the household once per newly joined member while open", () => {
    const d = setup();
    expect(retryHousehold).not.toHaveBeenCalled();
    const push = d.watchProfiles.mock.calls[0][2] as (p: ProfileDoc[]) => void;
    const base: ProfileDoc[] = [{ uid: "o", displayName: "Ada", emailAlerts: false }, { uid: "s", displayName: "", emailAlerts: false }];
    act(() => push([...base, { uid: "n", displayName: "Neo", emailAlerts: false }]));
    expect(retryHousehold).toHaveBeenCalledTimes(1);
    act(() => push([...base, { uid: "n", displayName: "Neo R.", emailAlerts: false }]));
    expect(retryHousehold).toHaveBeenCalledTimes(1);
    act(() => push([...base, { uid: "n", displayName: "Neo", emailAlerts: false }, { uid: "m", displayName: "Mo", emailAlerts: false }]));
    expect(retryHousehold).toHaveBeenCalledTimes(2);
  });

  it("guest is asked to sign in", () => {
    setup({ anonymous: true });
    expect(screen.getByRole("heading", { level: 1, name: "People" })).toBeTruthy();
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
    act(() => ok([{ uid: "o", displayName: "Ada", emailAlerts: false }]));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("says when there are no open invites", () => {
    setup();
    expect(screen.getByText("No open invites.")).toBeTruthy();
  });

  it("shows an inline alert when an action fails", async () => {
    setup({ fail: { code: "functions/unavailable" } });
    fireEvent.click(screen.getByRole("button", { name: "Options for Unnamed member" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Remove" }));
    expect((await screen.findByRole("alert")).textContent).toContain("offline");
    expect(screen.getByRole("button", { name: "Options for Unnamed member" })).toBeTruthy();
  });

  describe("undo (P43)", () => {
    afterEach(() => vi.useRealTimers());
    it("Remove waits 8 s with an Undo before it writes", () => {
      vi.useFakeTimers();
      const d = setup({ undoMs: 8000, invites: [] });
      setProfileName(d, "s", "Dana");
      fireEvent.click(screen.getByRole("button", { name: "Options for Dana" }));
      fireEvent.click(screen.getByRole("menuitem", { name: "Remove" }));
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
      fireEvent.click(screen.getByRole("button", { name: "Options for Dana" }));
      fireEvent.click(screen.getByRole("menuitem", { name: "Remove" }));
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

});

function setProfileName(d: ReturnType<typeof setup>, uid: string, name: string) {
  const push = d.watchProfiles.mock.calls[0][2] as (p: ProfileDoc[]) => void;
  act(() => push([{ uid: "o", displayName: "Ada", emailAlerts: false }, { uid, displayName: name, emailAlerts: false }]));
}

describe("HouseholdScreen email alerts (P111)", () => {
  const sw = () => screen.getByRole("switch", { name: "Email me alerts" }) as HTMLInputElement;

  const panel = () => screen.getByRole("region", { name: "Your alerts" });

  it("comes first on the screen, before Members", () => {
    setup();
    const names = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(names.slice(0, 2)).toEqual(["Your alerts", "Members"]);
  });

  it("when off, says alerts reach only the phone and names the address it would use", () => {
    setup();
    expect(sw().checked).toBe(false);
    const hint = document.getElementById(sw().getAttribute("aria-describedby")!)!;
    expect(hint.textContent).toMatch(/^Off\./);
    expect(hint.textContent).toContain("o-person@example.com");
    expect(hint.textContent).toMatch(/confirms an alert\./);
  });

  it("when on, says email also goes to the address", () => {
    setup({ emailAlerts: true });
    expect(sw().checked).toBe(true);
    expect(within(panel()).getByText(/^On\./).textContent).toContain("o-person@example.com");
  });

  it("tells a backup contact what reaches them: unanswered critical alerts", () => {
    setup({ uid: "s", role: "secondary" });
    expect(within(panel()).getByText(/nobody answers a critical alert in time/)).toBeTruthy();
  });

  it("saves the member's own opt-in and says Saved next to the switch", async () => {
    const d = setup();
    fireEvent.click(sw());
    expect(sw().checked).toBe(true); // shows the new value while saving
    await waitFor(() => expect(d.setEmailAlerts).toHaveBeenCalledWith("o", "o", true));
    expect((await within(panel()).findByRole("status")).textContent).toBe("Saved.");
    const echo = d.watchProfiles.mock.calls[0][2] as (p: ProfileDoc[]) => void;
    act(() => echo([{ uid: "o", displayName: "Ada", emailAlerts: true }, { uid: "s", displayName: "", emailAlerts: false }]));
    expect(sw().checked).toBe(true);
  });

  it("goes back to the stored value and says so inside the panel when saving fails", async () => {
    setup({ saveFail: true });
    fireEvent.click(sw());
    expect((await within(panel()).findByRole("alert")).textContent).toMatch(/Couldn't save/);
    expect(sw().checked).toBe(false);
  });

  it("is not blocked by another action on the screen", () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Invite a backup contact" }));
    expect(sw().disabled).toBe(false);
  });

  it("is disabled when the account has no email address", () => {
    setup({ email: null });
    expect(sw().disabled).toBe(true);
  });

  it("a guest sees no email switch", () => {
    setup({ anonymous: true });
    expect(screen.queryByRole("switch", { name: "Email me alerts" })).toBeNull();
  });
});

describe("HouseholdScreen test email (P118)", () => {
  const panel = () => screen.getByRole("region", { name: "Your alerts" });
  const btn = () => within(panel()).getByRole("button", { name: /test email|Sending|Send again/ }) as HTMLButtonElement;
  const fail = (code: string, message: string, details?: unknown) => async () => {
    throw Object.assign(new Error(message), { code, details });
  };
  afterEach(() => vi.useRealTimers());

  it("is a full-size button (44 px), not a compact one", () => {
    setup();
    expect(btn().textContent).toBe("Send a test email");
    expect(btn().classList.contains("compact")).toBe(false);
  });

  it("shows the button with email alerts on too", () => {
    setup({ emailAlerts: true });
    expect(btn().textContent).toBe("Send a test email");
  });

  it("hides the button when the account has no email address", () => {
    setup({ email: null });
    expect(screen.queryByRole("button", { name: "Send a test email" })).toBeNull();
  });

  it("a guest sees no test email button", () => {
    setup({ anonymous: true });
    expect(screen.queryByRole("button", { name: /test email/ })).toBeNull();
  });

  it("sends, names the subject to look for, then waits a minute before the next", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let finish: () => void = () => {};
    const d = setup({ testEmail: () => new Promise<void>((r) => { finish = r; }) });
    fireEvent.click(btn());
    expect(btn().textContent).toBe("Sending…");
    expect(btn().disabled).toBe(true);
    expect(d.sendTestEmail).toHaveBeenCalledWith("o");
    await act(async () => finish());
    expect(within(panel()).getByRole("status").textContent).toBe(
      'Sent to o-person@example.com. Look for "Hearthguard test email" in your inbox or spam folder.',
    );
    expect(btn().textContent).toBe("Send again in 60 s");
    expect(btn().disabled).toBe(true);
    await act(async () => { vi.advanceTimersByTime(59_000); });
    expect(btn().textContent).toBe("Send again in 1 s");
    await act(async () => { vi.advanceTimersByTime(1_000); });
    expect(btn().textContent).toBe("Send a test email");
    expect(btn().disabled).toBe(false);
  });

  it("too soon: counts down from the server's wait, in quiet text", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    setup({ testEmail: fail("functions/resource-exhausted", "too-soon [429]", { retryAfterSec: 42 }) });
    fireEvent.click(btn());
    const note = await within(panel()).findByText("You can send one test email a minute.");
    expect(note.className).toContain("muted");
    expect(within(panel()).queryByRole("alert")).toBeNull();
    expect(btn().textContent).toBe("Send again in 42 s");
    expect(btn().disabled).toBe(true);
  });

  it("daily limit: quiet text and the button stays off", async () => {
    setup({ testEmail: fail("functions/resource-exhausted", "daily-limit [429]") });
    fireEvent.click(btn());
    const note = await within(panel()).findByText("You've sent 5 test emails today. Try again tomorrow.");
    expect(note.className).toContain("muted");
    expect(btn().disabled).toBe(true);
  });

  it("unverified address: quiet text with the fix", async () => {
    setup({ testEmail: fail("functions/failed-precondition", "no-verified-email [400]") });
    fireEvent.click(btn());
    const note = await within(panel()).findByText(/isn't verified/);
    expect(note.textContent).toBe("Your Google account's email isn't verified, so Hearthguard can't email it. Verify it in your Google account, then try again.");
    expect(note.className).toContain("muted");
  });

  it("email not set up: says alerts reach the phone only and hides the button", async () => {
    setup({ testEmail: fail("functions/unavailable", "email-off [503]") });
    fireEvent.click(btn());
    const note = await within(panel()).findByText("Email isn't set up on this hub yet, so alerts reach only your phone.");
    expect(note.className).toContain("muted");
    expect(within(panel()).queryByText(/Turn this on/)).toBeNull();
    expect(within(panel()).queryByRole("button", { name: /test email/ })).toBeNull();
  });

  it.each([
    ["functions/unavailable", "unavailable", "Couldn't send. Check your connection and try again."],
    ["functions/internal", "send-failed [500]", "Couldn't send the test email. Try again in a minute."],
  ])("real failures stay as alerts: %s %s", async (code, message, text) => {
    setup({ testEmail: fail(code, message) });
    fireEvent.click(btn());
    expect((await within(panel()).findByRole("alert")).textContent).toBe(text);
    expect(btn().disabled).toBe(false);
  });

  it("clears the last message when sending again", async () => {
    setup({ testEmail: fail("functions/internal", "send-failed") });
    fireEvent.click(btn());
    await within(panel()).findByRole("alert");
    fireEvent.click(btn());
    expect(within(panel()).queryByRole("alert")).toBeNull();
  });

  it("clears the sent line when the switch changes", async () => {
    setup();
    fireEvent.click(btn());
    await within(panel()).findByText(/^Sent to/);
    fireEvent.click(screen.getByRole("switch", { name: "Email me alerts" }));
    expect(within(panel()).queryByText(/^Sent to/)).toBeNull();
  });
});
