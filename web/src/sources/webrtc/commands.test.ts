import { afterEach, describe, expect, it, vi } from "vitest";
import { CommandChannel, PING_HANDLER, randomId, type ChannelLike, type Command } from "./commands";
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

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("randomId", () => {
  it("works without crypto.randomUUID (an insecure http origin)", async () => {
    vi.stubGlobal("crypto", {});
    const a = randomId();
    expect(a).toMatch(/^[a-z0-9]{8,64}$/);
    expect(randomId()).not.toBe(a);
    const [hubCh, nodeCh] = linkedChannels();
    new CommandChannel(nodeCh, { handlers: PING_HANDLER });
    await expect(new CommandChannel(hubCh).ping()).resolves.toBeGreaterThanOrEqual(0);
  });
});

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

  it("honours a per-call timeout longer than the channel default (P34 check-in)", async () => {
    vi.useFakeTimers();
    const [hubCh] = linkedChannels();
    const hub = new CommandChannel(hubCh, { timeoutMs: 1000 });
    let settled = false;
    const p = hub.send({ type: "check-in" }, { timeoutMs: 40_000 }).catch((e: Error) => {
      settled = true;
      return e;
    });
    await vi.advanceTimersByTimeAsync(39_000);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(String(await p)).toMatch("command timed out");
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

  it("treats Object.prototype names as unknown commands", async () => {
    const [hubCh, nodeCh] = linkedChannels();
    const hub = new CommandChannel(hubCh);
    new CommandChannel(nodeCh, { handlers: PING_HANDLER });
    for (const type of ["constructor", "toString", "__proto__"]) {
      expect(await hub.send({ type })).toMatchObject({ type: "error", reason: "unknown command" });
    }
  });

  it("still replies when an onCommand listener throws", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const [hubCh, nodeCh] = linkedChannels();
    const hub = new CommandChannel(hubCh);
    const node = new CommandChannel(nodeCh, { handlers: PING_HANDLER });
    node.onCommand(() => {
      throw new Error("listener bug");
    });
    expect(await hub.send({ type: "ping", sentAt: 1 })).toMatchObject({ type: "pong", sentAt: 1 });
    expect(err).toHaveBeenCalled();
    err.mockRestore();
  });

  it("turns an async-rejecting handler into an error reply", async () => {
    const [hubCh, nodeCh] = linkedChannels();
    const hub = new CommandChannel(hubCh);
    new CommandChannel(nodeCh, { handlers: { slow: () => Promise.reject(new Error("later")) } });
    expect(await hub.send({ type: "slow" })).toMatchObject({ type: "error", reason: "later" });
  });

  it("ignores non-JSON and malformed messages", async () => {
    const [hubCh, nodeCh] = linkedChannels();
    const hub = new CommandChannel(hubCh);
    const seen: Command[] = [];
    hub.onCommand((c) => seen.push(c));
    nodeCh.send("not json");
    nodeCh.send("null");
    nodeCh.send(JSON.stringify({ type: "x" }));
    expect(seen).toEqual([]);
  });

  it("strips a caller-supplied reply key from outgoing commands", async () => {
    const [hubCh, nodeCh] = linkedChannels();
    const hub = new CommandChannel(hubCh);
    const node = new CommandChannel(nodeCh, { handlers: PING_HANDLER });
    const seen: Command[] = [];
    node.onCommand((c) => seen.push(c));
    await hub.send({ type: "ping", reply: true });
    expect(seen).toHaveLength(1);
  });

  it("ping rejects when the peer answers with an error", async () => {
    const [hubCh, nodeCh] = linkedChannels();
    const hub = new CommandChannel(hubCh);
    new CommandChannel(nodeCh);
    await expect(hub.ping()).rejects.toThrow("unknown command");
  });

  it("clears its timers after a reply and after close", async () => {
    vi.useFakeTimers();
    const [hubCh, nodeCh] = linkedChannels();
    const hub = new CommandChannel(hubCh);
    new CommandChannel(nodeCh, { handlers: PING_HANDLER });
    await hub.send({ type: "ping" });
    expect(vi.getTimerCount()).toBe(0);
    const p = hub.send({ type: "slow" }).catch(() => {});
    hub.close();
    await p;
    expect(vi.getTimerCount()).toBe(0);
  });

  it("does not throw when the channel closes before the reply is sent", async () => {
    const [hubCh, nodeCh] = linkedChannels();
    const hub = new CommandChannel(hubCh);
    new CommandChannel(nodeCh, {
      handlers: {
        late: async () => {
          nodeCh.close();
          return { type: "ok" };
        },
      },
    });
    await expect(hub.send({ type: "late" })).rejects.toThrow("channel closed");
  });
});
