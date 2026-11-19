import { describe, expect, it } from "vitest";
import type { Caller } from "./members.js";
import { iceServersFor, turnCredentials } from "./turn.js";

const user: Caller = { uid: "u1", anonymous: false };
const guest: Caller = { uid: "g1", anonymous: true };
const cfg = { secret: "s", host: "203.0.113.7" };
const NOW = 1_764_000_000;

describe("turnCredentials", () => {
  it("matches the coturn REST vector (openssl HMAC-SHA1)", () => {
    const c = turnCredentials("test-secret", "uid-123", NOW - 86_400, 86_400);
    expect(c.username).toBe("1764000000:uid-123");
    expect(c.credential).toBe("kY33MdC6qkTUQhAgu7YWX6z6xmk=");
    expect(c.expiresAt).toBe(1_764_000_000_000);
  });
});

describe("iceServersFor", () => {
  it("rejects a signed-out caller", () => {
    expect(() => iceServersFor(null, cfg, NOW)).toThrow(expect.objectContaining({ code: "unauthenticated" }));
  });

  it("rejects an anonymous caller", () => {
    expect(() => iceServersFor(guest, cfg, NOW)).toThrow(expect.objectContaining({ code: "permission-denied" }));
  });

  it("returns STUN plus TURN credentials for a user", () => {
    const r = iceServersFor(user, cfg, NOW);
    expect(r.iceServers[0]).toEqual({ urls: "stun:stun.l.google.com:19302" });
    expect(r.iceServers[1].urls).toEqual(["turn:203.0.113.7:3478?transport=udp", "turn:203.0.113.7:3478?transport=tcp"]);
    expect(r.iceServers[1].username).toBe("1764115200:u1");
    expect(r.iceServers[1].credential).toMatch(/^[A-Za-z0-9+/]+=*$/);
    expect(r.expiresAt).toBe(1_764_115_200_000);
  });

  it("one username per user per UTC day, so coturn's per-username quota is a per-user quota", () => {
    const day = 86_400 * 20_400; // a UTC midnight
    const a = iceServersFor(user, cfg, day + 10).iceServers[1];
    const b = iceServersFor(user, cfg, day + 86_399).iceServers[1];
    const next = iceServersFor(user, cfg, day + 86_400).iceServers[1];
    expect(a.username).toBe(b.username);
    expect(a.credential).toBe(b.credential);
    expect(a.username).toBe(`${day + 2 * 86_400}:u1`); // valid 24 to 48 h
    expect(next.username).not.toBe(a.username);
  });

  it("returns STUN only when the relay is not configured", () => {
    expect(iceServersFor(user, { secret: "", host: "1.2.3.4" }, NOW).iceServers).toEqual([{ urls: "stun:stun.l.google.com:19302" }]);
    const r = iceServersFor(user, { secret: "s", host: "" }, NOW);
    expect(r.iceServers).toHaveLength(1);
    expect(r.expiresAt).toBe((NOW + 3600) * 1000);
  });
});
