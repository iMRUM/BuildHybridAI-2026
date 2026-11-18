import { describe, expect, it } from "vitest";
import { Timestamp } from "firebase/firestore";
import { ago, eventTime, ms } from "./format";
import { event } from "./fixtures.test-util";

describe("format", () => {
  it("eventTime: null createdAt is just now", () => {
    expect(eventTime(event({ createdAt: null }), 5_000_000)).toBe("just now");
  });
  it("eventTime: recent is just now, older is HH:MM", () => {
    const now = new Date(2026, 10, 18, 14, 2, 30).getTime();
    expect(eventTime(event({ createdAt: Timestamp.fromMillis(now - 10_000) }), now)).toBe("just now");
    expect(eventTime(event({ createdAt: Timestamp.fromMillis(now - 120_000) }), now)).toBe("14:00");
  });
  it("ms", () => {
    expect(ms(null)).toBe("—");
    expect(ms(5400)).toBe("5.4 s");
    expect(ms(820)).toBe("820 ms");
  });
  it("ago", () => {
    expect(ago(88_000, 100_000)).toBe("12 s ago");
    expect(ago(100_000 - 180_000, 100_000)).toBe("3 min ago");
  });
});
