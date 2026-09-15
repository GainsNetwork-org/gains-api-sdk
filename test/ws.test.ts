import { describe, expect, it } from "vitest";
import { GainsWebSocket, type ChannelMessage, type WebSocketLike } from "../src/ws.js";

type Registration =
  | [type: "open", listener: () => void]
  | [type: "close", listener: (event: { code: number; reason: string }) => void]
  | [type: "error", listener: (event: unknown) => void]
  | [type: "message", listener: (event: { data: unknown }) => void];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

class FakeSocket implements WebSocketLike {
  static instances: FakeSocket[] = [];
  readonly readyState = 1;
  readonly sent: Record<string, unknown>[] = [];
  private readonly opens: (() => void)[] = [];
  private readonly closes: ((event: { code: number; reason: string }) => void)[] = [];
  private readonly messages: ((event: { data: unknown }) => void)[] = [];

  constructor(readonly url: string) {
    FakeSocket.instances.push(this);
    queueMicrotask(() => {
      for (const listener of this.opens) listener();
    });
  }

  send(data: string): void {
    const payload: unknown = JSON.parse(data);
    if (!isRecord(payload)) throw new Error("the client sent something that is not an object");
    this.sent.push(payload);
    if (payload.op === "subscribe") {
      const { channel, market, interval } = payload;
      queueMicrotask(() => {
        this.serverSays({ op: "subscribed", channel, market, interval });
      });
    }
  }

  close(): void {
    for (const listener of this.closes) listener({ code: 1000, reason: "closed" });
  }

  addEventListener(...registration: Registration): void {
    if (registration[0] === "open") this.opens.push(registration[1]);
    else if (registration[0] === "close") this.closes.push(registration[1]);
    else if (registration[0] === "message") this.messages.push(registration[1]);
  }

  serverSays(message: Record<string, unknown>): void {
    for (const listener of this.messages) listener({ data: JSON.stringify(message) });
  }
}

function lastSocket(): FakeSocket {
  const socket = FakeSocket.instances.at(-1);
  if (socket === undefined) throw new Error("no socket was opened");
  return socket;
}

function client(): GainsWebSocket {
  return new GainsWebSocket({
    url: "wss://example.test/v1/arbitrum/ws",
    chain: "arbitrum",
    WebSocket: FakeSocket,
    reconnect: false,
  });
}

const tradesSnapshot = { channel: "trades", market: "BTC/USD", snapshot: true, data: [] };

describe("GainsWebSocket snapshots", () => {
  it("replays a snapshot that arrived before the first listener, once", async () => {
    const ws = client();
    await ws.subscribe({ channel: "trades", market: "BTC/USD" });
    lastSocket().serverSays(tradesSnapshot);

    const first: ChannelMessage[] = [];
    ws.on("trades", (message) => {
      first.push(message);
    });
    const second: ChannelMessage[] = [];
    ws.on("trades", (message) => {
      second.push(message);
    });

    expect(first).toHaveLength(1);
    expect(first[0]).toMatchObject({ channel: "trades", snapshot: true });
    expect(second).toHaveLength(0);
  });

  it("does not hold back an update that is not a snapshot", async () => {
    const ws = client();
    await ws.subscribe({ channel: "trades", market: "BTC/USD" });
    lastSocket().serverSays({ ...tradesSnapshot, snapshot: false });
    const seen: ChannelMessage[] = [];
    ws.on("trades", (message) => {
      seen.push(message);
    });
    expect(seen).toHaveLength(0);
  });

  it("delivers the snapshot as the first message of a for-await loop started after subscribing", async () => {
    const ws = client();
    await ws.subscribe({ channel: "trades", market: "BTC/USD" });
    lastSocket().serverSays(tradesSnapshot);
    for await (const message of ws.messages("trades")) {
      expect(message).toMatchObject({ channel: "trades", market: "BTC/USD", snapshot: true });
      break;
    }
  });

  it("keeps live delivery to listeners that are already attached", async () => {
    const ws = client();
    const seen: ChannelMessage[] = [];
    ws.on("trades", (message) => {
      seen.push(message);
    });
    await ws.subscribe({ channel: "trades", market: "BTC/USD" });
    lastSocket().serverSays(tradesSnapshot);
    lastSocket().serverSays({ ...tradesSnapshot, snapshot: false });
    expect(seen).toHaveLength(2);
  });
});
