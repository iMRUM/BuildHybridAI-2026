import { describe, expect, it } from "vitest";
import { selectEnv } from "./config";

describe("selectEnv", () => {
  it.each(["production", "development", "test", ""])("mode %j is the main project", (mode) => {
    const env = selectEnv(mode);
    expect(env.name).toBe("main");
    expect(env.firebaseConfig.projectId).toBe("hearthguard-2026");
    expect(env.recaptchaSiteKey).toBe("6LcyIyUuAAAAAJNTzyahRtFl7B_85C0jt8lT2TH8");
    expect(env.vapidKey).toBe(
      "BDOQmEQxe5nmAdrJ_a_YQj2nAwkU61u2kbPKafomHVmHSWElqbR8A_QOwafHHzr2khLS6WiOEk87w1yZrfchTlk",
    );
  });

  it("mode quota is the Sprint 2 quota project, without push", () => {
    const env = selectEnv("quota");
    expect(env.name).toBe("quota");
    expect(env.firebaseConfig.projectId).toBe("fbailogic26vrt-3058");
    expect(env.firebaseConfig.storageBucket).toBe("fbailogic26vrt-3058.firebasestorage.app");
    expect(env.firebaseConfig.appId).toBe("1:820208179144:web:3353df3037520cb863d2fd");
    expect(env.vapidKey).toBeNull();
  });
});
