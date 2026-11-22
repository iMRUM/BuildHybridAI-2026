import { describe, expect, it, vi } from "vitest";

// The quota project has no Web Push key: push reports "unsupported" and never asks for a token.
vi.mock("../firebase/config", () => ({ VAPID_KEY: null }));
vi.mock("firebase/firestore", () => ({}));
vi.mock("firebase/messaging", () => ({ getToken: vi.fn() }));
vi.mock("../firebase/app", () => ({ db: {}, getMessagingIfSupported: vi.fn().mockResolvedValue({}) }));

import { getToken } from "firebase/messaging";
import { enablePush, refreshPush } from "./push";

describe("push without a VAPID key", () => {
  it("enablePush and refreshPush resolve unsupported without requesting a token", async () => {
    // Push is otherwise fully available and already granted.
    vi.stubGlobal("Notification", { permission: "granted", requestPermission: vi.fn(async () => "granted") });
    Object.defineProperty(navigator, "serviceWorker", { value: { register: vi.fn(async () => ({})) }, configurable: true });
    await expect(enablePush("h", "u")).resolves.toBe("unsupported");
    await expect(refreshPush("h", "u")).resolves.toBe("unsupported");
    expect(getToken).not.toHaveBeenCalled();
  });
});
