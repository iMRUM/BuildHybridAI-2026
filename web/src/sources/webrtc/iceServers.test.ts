import { describe, expect, it } from "vitest";
import { DEFAULT_ICE_SERVERS, parseIceServers } from "./signaling";

describe("parseIceServers", () => {
  it("uses public STUN when nothing is configured", () => {
    expect(parseIceServers(undefined)).toEqual(DEFAULT_ICE_SERVERS);
    expect(parseIceServers("  ")).toEqual(DEFAULT_ICE_SERVERS);
  });

  it("takes a JSON list of ICE servers", () => {
    const raw = '[{"urls":"turn:localhost:3478?transport=tcp","username":"dev","credential":"dev"}]';
    expect(parseIceServers(raw)).toEqual([{ urls: "turn:localhost:3478?transport=tcp", username: "dev", credential: "dev" }]);
  });

  it("falls back to public STUN on bad JSON or a non-list", () => {
    expect(parseIceServers("not json")).toEqual(DEFAULT_ICE_SERVERS);
    expect(parseIceServers('{"urls":"stun:x"}')).toEqual(DEFAULT_ICE_SERVERS);
    expect(parseIceServers('[{"nope":1}]')).toEqual(DEFAULT_ICE_SERVERS);
  });
});
