import { describe, expect, it } from "vitest";
import { decisionPath } from "./decisionPath";
import { cv, dv, event, rule } from "./fixtures.test-util";

describe("decisionPath", () => {
  const r = rule({ confirmInCloud: true });
  it("device only, rule not confirmed in cloud → on-device", () => {
    expect(decisionPath(event({ device: dv, cloud: null, status: "confirmed" }), rule({ confirmInCloud: false })).text).toBe("on-device");
  });
  it("pending → checking in the cloud", () => {
    expect(decisionPath(event({ status: "pending" }), r).text).toBe("on-device → checking in the cloud…");
  });
  it("device + cloud confirmed", () => {
    expect(decisionPath(event({ cloud: cv(true) }), r)).toEqual({ kind: "device-cloud-confirmed", text: "on-device → cloud confirmed" });
  });
  it("dismissed → false alarm avoided", () => {
    expect(decisionPath(event({ cloud: cv(false), status: "dismissed" }), r).text).toBe("on-device → cloud said no (false alarm avoided)");
  });
  it("fail open: confirmInCloud rule, confirmed, no cloud verdict", () => {
    expect(decisionPath(event({ cloud: null, status: "confirmed" }), r)).toEqual({
      kind: "fail-open",
      text: "on-device → cloud didn't answer, alert sent anyway",
    });
  });
  it("audio → cloud (audio)", () => {
    expect(decisionPath(event({ device: null, cloud: cv(true), modality: "audio" }), r).text).toBe("cloud (audio)");
  });
  it("visual without device → cloud vision", () => {
    expect(decisionPath(event({ device: null, cloud: cv(true), modality: "visual" }), r).text).toBe("cloud vision");
  });
  it("unknown rule, device only → on-device", () => {
    expect(decisionPath(event({ cloud: null, status: "confirmed" }), undefined).text).toBe("on-device");
  });
});
