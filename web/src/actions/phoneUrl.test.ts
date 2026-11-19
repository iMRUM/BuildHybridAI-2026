import { describe, expect, it } from "vitest";
import { toPhoneUrl } from "./phoneUrl";

const LAN = "http://192.168.1.5:5173";

describe("toPhoneUrl", () => {
  it("rewrites the emulator host to the join origin's host", () => {
    expect(toPhoneUrl("http://127.0.0.1:9199/v0/b/b/o/x", { emulator: true, joinOrigin: LAN })).toBe(
      "http://192.168.1.5:9199/v0/b/b/o/x",
    );
    expect(toPhoneUrl("http://localhost:9199/v0/b/b/o/x?alt=media", { emulator: true, joinOrigin: LAN })).toBe(
      "http://192.168.1.5:9199/v0/b/b/o/x?alt=media",
    );
  });

  it("keeps 127.0.0.1 when the join origin is localhost", () => {
    expect(toPhoneUrl("http://127.0.0.1:9199/v0/b/b/o/x", { emulator: true, joinOrigin: "http://localhost:5173" })).toBe(
      "http://127.0.0.1:9199/v0/b/b/o/x",
    );
    expect(toPhoneUrl("http://localhost:9199/v0/b/b/o/x", { emulator: true, joinOrigin: "http://localhost:5173" })).toBe(
      "http://127.0.0.1:9199/v0/b/b/o/x",
    );
  });

  it("leaves storage urls and other ports unchanged", () => {
    const s = "https://firebasestorage.googleapis.com/v0/b/b/o/households%2Fh%2Fsounds%2Fx?alt=media&token=t";
    expect(toPhoneUrl(s, { emulator: true, joinOrigin: LAN })).toBe(s);
    expect(toPhoneUrl("http://127.0.0.1:9198/x", { emulator: true, joinOrigin: LAN })).toBe("http://127.0.0.1:9198/x");
  });

  it("makes /sounds/... absolute", () => {
    expect(toPhoneUrl("/sounds/bark.mp3", { emulator: true, joinOrigin: LAN })).toBe(`${LAN}/sounds/bark.mp3`);
    expect(toPhoneUrl("/sounds/bark.mp3", { emulator: false, joinOrigin: `${LAN}/` })).toBe(`${LAN}/sounds/bark.mp3`);
  });

  it("does nothing else when emulator is false", () => {
    expect(toPhoneUrl("http://127.0.0.1:9199/v0/b/b/o/x", { emulator: false, joinOrigin: LAN })).toBe(
      "http://127.0.0.1:9199/v0/b/b/o/x",
    );
  });
});
