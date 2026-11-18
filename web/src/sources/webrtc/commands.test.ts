import { afterEach, describe, expect, it, vi } from "vitest";
import { CommandChannel, PING_HANDLER, type ChannelLike, type Command } from "./commands";
import { FakeDataChannel, FakePeer } from "./fakePeer.test-util";

// Compile-time check: a real RTCDataChannel is usable as a ChannelLike.
export const _real: (ch: RTCDataChannel) => ChannelLike = (ch) => ch;

function linkedChannels(): [FakeDataChannel, FakeDataChannel] {
  const a = new FakePeer({}, []);
  const b = new FakePeer({}, []);
  const ch = a.createDataChannel("cmd", { ordered: true });
  a.connect(b);
  return [ch, b.channels[0]];
}

afterEach(() => vi.useRealTimers());

describe("CommandChannel", () => {
  it("round-trips a ping and the node side sees the command", async () => {
    const [hubCh, nodeCh] = linkedChannels();
    const hub = new CommandChannel(hubCh);
    const node = new CommandChannel(nodeCh, { handlers: PING_HANDLER });
    const seen: Command[] = [];
    node.onCommand((c) => seen.push(c));
    const rtt = await hub.ping();
    expect(rtt).toBeGreaterThanOrEqual(0);
    expect(seen.map((c) => c.type)).toEqual(["ping"]);
  });

  it("answers an unknown command type with an error reply", async () => {
    const [hubCh, nodeCh] = linkedChannels();
    const hub = new CommandChannel(hubCh);
    new CommandChannel(nodeCh, { handlers: PING_HANDLER });
    const r = await hub.send({ type: "nope" });
    expect(r).toMatchObject({ type: "error", reason: "unknown command" });
  });

  it("rejects with 'command timed out' when no reply arrives", async () => {
    vi.useFakeTimers();
    const [hubCh] = linkedChannels();
    const hub = new CommandChannel(hubCh, { timeoutMs: 1000 });
    const assertion = expect(hub.send({ type: "ping" })).rejects.toThrow("command timed out");
    await vi.advanceTimersByTimeAsync(1000);
    await assertion;
  });

  it("rejects with 'channel closed' when the channel is not open", async () => {
    const [hubCh] = linkedChannels();
    const hub = new CommandChannel(hubCh);
    hubCh.close();
    await expect(hub.send({ type: "ping" })).rejects.toThrow("channel closed");
  });

  it("rejects an in-flight command when the channel closes", async () => {
    const [hubCh] = linkedChannels();
    const hub = new CommandChannel(hubCh);
    const assertion = expect(hub.send({ type: "ping" })).rejects.toThrow("channel closed");
    hubCh.close();
    await assertion;
  });

  it("ignores replies with unknown ids", async () => {
    const [hubCh, nodeCh] = linkedChannels();
    const hub = new CommandChannel(hubCh, { newId: () => "real" });
    const seen: Command[] = [];
    hub.onCommand((c) => seen.push(c));
    const p = hub.send({ type: "ping" });
    nodeCh.send(JSON.stringify({ id: "stray", type: "pong", reply: true }));
    nodeCh.send(JSON.stringify({ id: "real", type: "pong", reply: true }));
    await expect(p).resolves.toMatchObject({ id: "real", type: "pong" });
    expect(seen).toEqual([]);
  });

  it("turns a throwing handler into an error reply", async () => {
    const [hubCh, nodeCh] = linkedChannels();
    const hub = new CommandChannel(hubCh);
    new CommandChannel(nodeCh, {
      handlers: {
        boom: () => {
          throw new Error("bad");
        },
      },
    });
    expect(await hub.send({ type: "boom" })).toMatchObject({ type: "error", reason: "bad" });
  });
});
