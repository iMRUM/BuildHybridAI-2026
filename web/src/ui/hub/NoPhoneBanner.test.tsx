import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { Timestamp } from "firebase/firestore";
import { event } from "./fixtures.test-util";
import { clockTime } from "../alerts/escalation";
import { NoPhoneBanner, noPhoneTarget } from "./NoPhoneBanner";

const missed = (p: Parameters<typeof event>[0] = {}) => event({ notifyResult: "no-devices", ...p });
const seen = { by: "u1", at: Timestamp.fromMillis(1_002_000), kind: "seen" as const };

describe("noPhoneTarget (P61)", () => {
  it("is null when no open alert reached no phone", () => {
    expect(noPhoneTarget([])).toBeNull();
    expect(noPhoneTarget([event({ notifyResult: "sent" }), event({ id: "e2" })])).toBeNull();
    expect(noPhoneTarget([missed({ ack: seen })])).toBeNull();
    expect(noPhoneTarget([missed({ status: "dismissed" })])).toBeNull();
    expect(noPhoneTarget([missed({ severity: "info" })])).toBeNull();
  });

  it("picks the newest open alert that reached no phone", () => {
    const older = missed({ id: "old", createdAt: Timestamp.fromMillis(1_000_000) });
    const newer = missed({ id: "new", createdAt: Timestamp.fromMillis(2_000_000) });
    expect(noPhoneTarget([older, newer])?.id).toBe("new");
    expect(noPhoneTarget([newer, older])?.id).toBe("new");
    expect(noPhoneTarget([older, missed({ id: "pending-time", createdAt: null })])?.id).toBe("pending-time");
  });
});

describe("NoPhoneBanner (P61)", () => {
  const time = clockTime(1_000_000);
  const copy = `No phone got the last alert: Unattended fire — Kitchen, ${time}. Turn on alerts on a phone so the next one reaches you.`;

  it("names the alert that reached no phone", () => {
    render(<NoPhoneBanner events={[missed()]} />);
    expect(screen.getByRole("status")).toHaveTextContent(copy);
  });

  it("says nothing when every alert reached a phone", () => {
    const { container } = render(<NoPhoneBanner events={[event({ notifyResult: "sent" })]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("stays dismissed for that alert, and comes back for a newer one", () => {
    const first = missed({ id: "e1" });
    const { rerender } = render(<NoPhoneBanner events={[first]} />);
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByRole("status")).toBeNull();
    rerender(<NoPhoneBanner events={[first]} />);
    expect(screen.queryByRole("status")).toBeNull();
    const second = missed({ id: "e2", ruleName: "Baby crying", room: "Nursery", createdAt: Timestamp.fromMillis(2_000_000) });
    rerender(<NoPhoneBanner events={[second, first]} />);
    expect(screen.getByRole("status")).toHaveTextContent("No phone got the last alert: Baby crying — Nursery");
  });

  it("does not come back for an older alert after the dismissed one is acknowledged", () => {
    const older = missed({ id: "e1", createdAt: Timestamp.fromMillis(1_000_000) });
    const newer = missed({ id: "e2", createdAt: Timestamp.fromMillis(2_000_000) });
    const { rerender } = render(<NoPhoneBanner events={[newer, older]} />);
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    rerender(<NoPhoneBanner events={[{ ...newer, ack: seen }, older]} />);
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("dismissing an alert still waiting for its time hides it, and a later alert shows again", () => {
    const pending = missed({ id: "e1", createdAt: null });
    const { rerender } = render(<NoPhoneBanner events={[pending]} />);
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    rerender(<NoPhoneBanner events={[{ ...pending, createdAt: Timestamp.fromMillis(Date.now() - 1_000) }]} />);
    expect(screen.queryByRole("status")).toBeNull();
    rerender(<NoPhoneBanner events={[missed({ id: "e2", createdAt: Timestamp.fromMillis(Date.now() + 60_000) })]} />);
    expect(screen.getByRole("status")).toBeInTheDocument();
  });

  it("goes away once the alert is acknowledged anywhere", () => {
    const { rerender } = render(<NoPhoneBanner events={[missed()]} />);
    expect(screen.getByRole("status")).toBeInTheDocument();
    rerender(<NoPhoneBanner events={[missed({ ack: seen })]} />);
    expect(screen.queryByRole("status")).toBeNull();
  });
});
