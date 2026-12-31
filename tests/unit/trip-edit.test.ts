import { describe, expect, it } from "vitest";

import type { Json0Op } from "../../src/ot/apply.js";
import { ShareDbError } from "../../src/wanderlog/sharedb.js";
import {
  TripMutationCache,
  type TripMutationClient,
} from "../../src/wanderlog/trip-cache.js";

type Outcome = "ok" | Error;

class ScriptedClient implements TripMutationClient {
  readonly submitted: Json0Op[][] = [];
  subscribeCount = 0;

  constructor(
    private readonly server: { doc: { count: number } },
    private readonly outcomes: Outcome[],
  ) {}

  async subscribe(): Promise<{ version: number; snapshot: unknown }> {
    this.subscribeCount += 1;
    return { version: 1, snapshot: structuredClone(this.server.doc) };
  }

  async submit(ops: Json0Op[]): Promise<void> {
    this.submitted.push(ops);
    await new Promise((resolve) => setTimeout(resolve, 1));
    const outcome = this.outcomes.shift() ?? "ok";
    if (outcome instanceof Error) {
      throw outcome;
    }
    this.server.doc.count = ops[0]!.oi as number;
  }

  close(): void {}
  onRemoteOp(): void {}
  onClose(): void {}
}

function setCount(snapshot: unknown, delta = 1) {
  const count = (snapshot as { count: number }).count;
  return {
    ops: [{ p: ["count"], od: count, oi: count + delta }],
    result: count + delta,
  };
}

const notApplied = () =>
  new ShareDbError(
    "Referenced element is out of bounds",
    "ERR_OT_OP_NOT_APPLIED",
  );

describe("TripMutationCache.edit", () => {
  it("plans each edit on the result of the previous one", async () => {
    const server = { doc: { count: 0 } };
    const client = new ScriptedClient(server, []);
    const cache = new TripMutationCache(() => client);

    const results = await Promise.all([
      cache.edit("trip", (snapshot) => setCount(snapshot)),
      cache.edit("trip", (snapshot) => setCount(snapshot)),
    ]);

    expect(results).toEqual([1, 2]);
    expect(server.doc.count).toBe(2);
  });

  it("does not submit when the plan has no ops", async () => {
    const client = new ScriptedClient({ doc: { count: 0 } }, []);
    const cache = new TripMutationCache(() => client);

    await expect(
      cache.edit("trip", () => ({ ops: [], result: "unchanged" })),
    ).resolves.toBe("unchanged");
    expect(client.submitted).toEqual([]);
  });

  it("re-subscribes and re-plans when Wanderlog did not apply the op", async () => {
    const server = { doc: { count: 0 } };
    const client = new ScriptedClient(server, [notApplied()]);
    const cache = new TripMutationCache(() => client);
    let plans = 0;

    await expect(
      cache.edit("trip", (snapshot) => {
        plans += 1;
        return setCount(snapshot);
      }),
    ).resolves.toBe(1);

    expect(plans).toBe(2);
    expect(client.subscribeCount).toBe(2);
  });

  it("gives up after two retries", async () => {
    const client = new ScriptedClient({ doc: { count: 0 } }, [
      notApplied(),
      notApplied(),
      notApplied(),
    ]);
    const cache = new TripMutationCache(() => client);

    await expect(
      cache.edit("trip", (snapshot) => setCount(snapshot)),
    ).rejects.toThrow(
      "Wanderlog did not apply the change after 3 attempts (Referenced element is out of bounds). Check the trip with wanderlog_get_trip and try again.",
    );
    expect(client.submitted).toHaveLength(3);
  });

  it("does not retry when the outcome is unknown", async () => {
    const client = new ScriptedClient({ doc: { count: 0 } }, [
      new Error("Wanderlog did not confirm the change within 15 seconds."),
    ]);
    const cache = new TripMutationCache(() => client);

    await expect(
      cache.edit("trip", (snapshot) => setCount(snapshot)),
    ).rejects.toThrow("did not confirm");
    expect(client.submitted).toHaveLength(1);
  });
});
