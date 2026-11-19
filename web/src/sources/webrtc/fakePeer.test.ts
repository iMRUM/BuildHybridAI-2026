import { describe, expect, it } from "vitest";
import { createFakePeerPair, type FakePeer } from "./fakePeer.test-util";

function pair() {
  const { factory, peers } = createFakePeerPair();
  factory({});
  factory({});
  return peers as [FakePeer, FakePeer];
}

describe("FakePeer", () => {
  it("auto-links once both peers have both descriptions: datachannel event on the answerer", async () => {
    const [a, b] = pair();
    const ch = a.createDataChannel("cmd", { ordered: true });
    const got: string[] = [];
    b.addEventListener("datachannel", (e) => got.push(e.channel.label));
    const offer = await a.createOffer();
    await a.setLocalDescription(offer);
    await b.setRemoteDescription(offer);
    expect(got).toEqual([]);
    await b.setLocalDescription(); // implicit answer
    expect(b.localDescription?.type).toBe("answer");
    await a.setRemoteDescription(b.localDescription!);
    expect(got).toEqual(["cmd"]);
    expect(ch.readyState).toBe("open");
  });

  it("implicit setLocalDescription() makes an offer when there is no remote offer", async () => {
    const [a] = pair();
    await a.setLocalDescription();
    expect(a.localDescription?.type).toBe("offer");
  });

  it("emitCandidate(null) fires the end-of-candidates event", () => {
    const [a] = pair();
    const seen: unknown[] = [];
    a.addEventListener("icecandidate", (e) => seen.push(e.candidate));
    a.emitCandidate("cand-1");
    a.emitCandidate(null);
    expect(seen[0]).toMatchObject({ candidate: "cand-1" });
    expect(seen[1]).toBeNull();
  });

  it("addIceCandidate and createAnswer before a remote description throw InvalidStateError", async () => {
    const [a] = pair();
    await expect(a.addIceCandidate({ candidate: "x" })).rejects.toMatchObject({ name: "InvalidStateError" });
    await expect(a.createAnswer()).rejects.toMatchObject({ name: "InvalidStateError" });
  });

  it("records offer options", async () => {
    const [a] = pair();
    await a.createOffer({ iceRestart: true });
    expect(a.offers).toEqual([{ iceRestart: true }]);
  });
});
