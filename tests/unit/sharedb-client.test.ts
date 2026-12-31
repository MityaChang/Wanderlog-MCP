import { EventEmitter } from "node:events";

import { afterEach, describe, expect, it, vi } from "vitest";

import type { Json0Op } from "../../src/ot/apply.js";
import {
  ShareDbClient,
  type ShareDbSocketFactory,
  type ShareDbSocketLike,
} from "../../src/wanderlog/sharedb.js";

class FakeSocket extends EventEmitter implements ShareDbSocketLike {
  readonly sent: unknown[] = [];
  isClosed = false;

  send(data: string): void {
    this.sent.push(JSON.parse(data));
  }

  close(): void {
    this.isClosed = true;
    this.emit("close");
  }

  open(): void {
    this.emit("open");
  }

  receive(frame: unknown): void {
    this.emit("message", JSON.stringify(frame));
  }
}

function createClient(socket: FakeSocket): ShareDbClient {
  const socketFactory: ShareDbSocketFactory = () => socket;

  return new ShareDbClient({ wanderlogCookie: "s%3Atest-cookie" }, "trip-key", {
    socketFactory,
  });
}

async function subscribeClient(socket: FakeSocket): Promise<ShareDbClient> {
  const client = createClient(socket);
  const subscription = client.subscribe();
  socket.open();
  socket.receive({ a: "hs", id: "session-1" });
  socket.receive({
    a: "s",
    c: "tripPlans",
    d: "trip-key",
    data: { v: 3, data: { title: "Draft" } },
  });
  await subscription;
  return client;
}

describe("ShareDbClient", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("handshakes after the server init, then subscribes", async () => {
    const socket = new FakeSocket();
    const client = createClient(socket);
    const subscription = client.subscribe();

    socket.open();
    expect(socket.sent).toEqual([]);

    socket.receive({ a: "init", protocol: 1, protocolMinor: 2 });
    expect(socket.sent).toEqual([
      { a: "hs", id: null, protocol: 1, protocolMinor: 2 },
    ]);

    socket.receive({ a: "hs", id: "session-1" });
    expect(socket.sent).toContainEqual({
      a: "s",
      c: "tripPlans",
      d: "trip-key",
    });

    socket.receive({
      a: "s",
      c: "tripPlans",
      d: "trip-key",
      data: { v: 7, data: { title: "Live trip" } },
    });

    await expect(subscription).resolves.toEqual({
      version: 7,
      snapshot: { title: "Live trip" },
    });
  });

  it("submits ops with the subscribed version and resolves by matching seq", async () => {
    const socket = new FakeSocket();
    const client = createClient(socket);
    const subscription = client.subscribe();

    socket.open();
    socket.receive({ a: "hs", id: "session-1" });
    socket.receive({
      a: "s",
      c: "tripPlans",
      d: "trip-key",
      data: { v: 3, data: { title: "Draft" } },
    });
    await subscription;

    const submission = client.submit([{ p: ["title"], oi: "Live" }]);

    expect(socket.sent).toContainEqual({
      a: "op",
      c: "tripPlans",
      d: "trip-key",
      v: 3,
      seq: 1,
      op: [{ p: ["title"], oi: "Live" }],
    });

    socket.receive({ a: "op", c: "tripPlans", d: "trip-key", v: 3, seq: 1 });

    await expect(submission).resolves.toBeUndefined();
  });

  it("submits the next op at the version after the acknowledged one", async () => {
    const socket = new FakeSocket();
    const client = createClient(socket);
    const subscription = client.subscribe();

    socket.open();
    socket.receive({ a: "hs", id: "session-1" });
    socket.receive({
      a: "s",
      c: "tripPlans",
      d: "trip-key",
      data: { v: 3, data: { title: "Draft" } },
    });
    await subscription;

    const firstSubmission = client.submit([{ p: ["title"], oi: "Live" }]);
    // Wanderlog acks with the version the op was applied at, as seen live.
    socket.receive({ a: "op", c: "tripPlans", d: "trip-key", v: 3, seq: 1 });
    await firstSubmission;

    const secondSubmission = client.submit([{ p: ["title"], oi: "Live 2" }]);

    expect(socket.sent).toContainEqual({
      a: "op",
      c: "tripPlans",
      d: "trip-key",
      v: 4,
      seq: 2,
      op: [{ p: ["title"], oi: "Live 2" }],
    });

    socket.receive({ a: "op", c: "tripPlans", d: "trip-key", v: 4, seq: 2 });
    await secondSubmission;
  });

  it("notifies listeners for remote op frames", async () => {
    const socket = new FakeSocket();
    const client = createClient(socket);
    const remoteOps: Json0Op[][] = [];
    const subscription = client.subscribe();

    client.onRemoteOp((ops) => remoteOps.push(ops));
    socket.open();
    socket.receive({ a: "hs", id: "session-1" });
    socket.receive({
      a: "s",
      c: "tripPlans",
      d: "trip-key",
      data: { v: 3, data: { title: "Draft" } },
    });
    await subscription;

    socket.receive({
      a: "op",
      c: "tripPlans",
      d: "trip-key",
      v: 3,
      op: [{ p: ["title"], oi: "Remote" }],
    });

    expect(remoteOps).toEqual([[{ p: ["title"], oi: "Remote" }]]);
  });

  it("rejects a submitted op when Wanderlog returns an error for its seq", async () => {
    const socket = new FakeSocket();
    const client = createClient(socket);
    const subscription = client.subscribe();

    socket.open();
    socket.receive({ a: "hs", id: "session-1" });
    socket.receive({
      a: "s",
      c: "tripPlans",
      d: "trip-key",
      data: { v: 3, data: { title: "Draft" } },
    });
    await subscription;

    const submission = client.submit([{ p: ["title"], oi: "Live" }]);

    socket.receive({
      a: "op",
      c: "tripPlans",
      d: "trip-key",
      seq: 1,
      error: { message: "version rejected" },
    });

    await expect(submission).rejects.toThrow("version rejected");
  });

  it("rejects empty submit ops without sending a frame", async () => {
    const socket = new FakeSocket();
    const client = createClient(socket);

    await expect(client.submit([])).rejects.toThrow(/empty/i);
    expect(socket.sent).toEqual([]);
  });

  it("rejects non-empty submit ops before subscription", async () => {
    const socket = new FakeSocket();
    const client = createClient(socket);

    await expect(client.submit([{ p: ["title"], oi: "Live" }])).rejects.toThrow(
      /subscription/i,
    );
    expect(socket.sent).toEqual([]);
  });

  it("requires a new subscription before submitting after close", async () => {
    const socket = new FakeSocket();
    const client = createClient(socket);
    const subscription = client.subscribe();

    socket.open();
    socket.receive({ a: "hs", id: "session-1" });
    socket.receive({
      a: "s",
      c: "tripPlans",
      d: "trip-key",
      data: { v: 3, data: { title: "Draft" } },
    });
    await subscription;

    client.close();

    await expect(client.submit([{ p: ["title"], oi: "Live" }])).rejects.toThrow(
      /subscription/i,
    );
  });

  it("closes the underlying socket", () => {
    const socket = new FakeSocket();
    const client = createClient(socket);

    const subscription = client.subscribe();
    socket.open();

    client.close();

    expect(socket.isClosed).toBe(true);
    return expect(subscription).rejects.toThrow(/closed/i);
  });

  it("rejects a subscription that gets no response in time and closes the socket", async () => {
    vi.useFakeTimers();
    const socket = new FakeSocket();
    const client = createClient(socket);
    const subscription = client.subscribe();
    socket.open();

    vi.advanceTimersByTime(15_000);

    await expect(subscription).rejects.toThrow(
      "Wanderlog did not respond to the trip subscription within 15 seconds.",
    );
    expect(socket.isClosed).toBe(true);
  });

  it("rejects an unacknowledged submit as possibly applied and closes the socket", async () => {
    const socket = new FakeSocket();
    const client = await subscribeClient(socket);
    vi.useFakeTimers();

    const submission = client.submit([{ p: ["title"], oi: "Live" }]);
    vi.advanceTimersByTime(15_000);

    await expect(submission).rejects.toThrow(
      /may or may not have been applied.*wanderlog_get_trip/,
    );
    expect(socket.isClosed).toBe(true);
  });

  it("does not time out an acknowledged submit", async () => {
    const socket = new FakeSocket();
    const client = await subscribeClient(socket);
    vi.useFakeTimers();

    const submission = client.submit([{ p: ["title"], oi: "Live" }]);
    socket.receive({ a: "op", c: "tripPlans", d: "trip-key", v: 3, seq: 1 });
    await submission;
    vi.advanceTimersByTime(15_000);

    expect(socket.isClosed).toBe(false);
  });

  it("notifies close listeners when the socket closes", async () => {
    const socket = new FakeSocket();
    const client = await subscribeClient(socket);
    let closed = 0;
    client.onClose(() => {
      closed += 1;
    });

    socket.close();

    expect(closed).toBe(1);
  });
  it("treats an op frame from another client as remote even when its seq matches ours", async () => {
    const socket = new FakeSocket();
    const client = await subscribeClient(socket);
    const remoteOps: Json0Op[][] = [];
    client.onRemoteOp((ops) => remoteOps.push(ops));
    let settled = false;

    const submission = client
      .submit([{ p: ["title"], oi: "Mine" }])
      .finally(() => {
        settled = true;
      });
    socket.receive({
      a: "op",
      c: "tripPlans",
      d: "trip-key",
      v: 3,
      seq: 1,
      src: "other-client",
      op: [{ p: ["title"], oi: "Theirs" }],
    });
    await Promise.resolve();

    expect(remoteOps).toEqual([[{ p: ["title"], oi: "Theirs" }]]);
    expect(settled).toBe(false);

    socket.receive({ a: "op", c: "tripPlans", d: "trip-key", v: 4, seq: 1 });
    await submission;
    client.submit([{ p: ["title"], oi: "Next" }]);
    expect(socket.sent.at(-1)).toMatchObject({ v: 5, seq: 2 });
  });

  it("ignores op frames for versions it already has", async () => {
    const socket = new FakeSocket();
    const client = await subscribeClient(socket);
    const remoteOps: Json0Op[][] = [];
    client.onRemoteOp((ops) => remoteOps.push(ops));

    const submission = client.submit([{ p: ["title"], oi: "Mine" }]);
    socket.receive({ a: "op", c: "tripPlans", d: "trip-key", v: 3, seq: 1 });
    await submission;
    socket.receive({
      a: "op",
      c: "tripPlans",
      d: "trip-key",
      v: 3,
      seq: 1,
      src: "me",
      op: [{ p: ["title"], oi: "Mine" }],
    });

    expect(remoteOps).toEqual([]);
  });

  it("keeps the ShareDB error code on a rejected op", async () => {
    const socket = new FakeSocket();
    const client = await subscribeClient(socket);

    const submission = client.submit([{ p: ["title"], oi: "Live" }]);
    socket.receive({
      a: "op",
      c: "tripPlans",
      d: "trip-key",
      v: 3,
      seq: 1,
      error: {
        code: "ERR_OT_OP_NOT_APPLIED",
        message: "Referenced element is out of bounds",
      },
    });

    await expect(submission).rejects.toMatchObject({
      code: "ERR_OT_OP_NOT_APPLIED",
      message: "Referenced element is out of bounds",
    });
  });
});
