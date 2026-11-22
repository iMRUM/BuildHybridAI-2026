import { describe, expect, it } from "vitest";
import { nodeMediaConstraints } from "./media";

describe("nodeMediaConstraints", () => {
  it("asks for 720p at up to 15 fps from the chosen camera, with audio", () => {
    expect(nodeMediaConstraints("rear")).toEqual({
      video: { facingMode: "environment", width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 15, max: 15 } },
      audio: true,
    });
    expect((nodeMediaConstraints("front").video as MediaTrackConstraints).facingMode).toBe("user");
  });
});
