import { applyJson0, type Json0Op } from "../ot/apply.js";
import { ShareDbClient, ShareDbError } from "./sharedb.js";
import type { ServerConfig } from "../config.js";

export interface TripMutationClient {
  subscribe(): Promise<{ version: number; snapshot: unknown }>;
  submit(ops: Json0Op[]): Promise<void>;
  close(): void;
  onRemoteOp(listener: (ops: Json0Op[]) => void): void;
  onClose(listener: () => void): void;
}

export type TripMutationClientFactory = (tripId: string) => TripMutationClient;

export type EditPlan<T> = (snapshot: unknown) => { ops: Json0Op[]; result: T };

const MAX_NOT_APPLIED_RETRIES = 2;

type CacheEntry = {
  client: TripMutationClient;
  snapshot: unknown;
};

export class TripMutationCache {
  private readonly entries = new Map<string, CacheEntry>();
  private readonly subscriptions = new Map<string, Promise<CacheEntry>>();
  private readonly submitQueues = new Map<string, Promise<unknown>>();

  constructor(private readonly clientFactory: TripMutationClientFactory) {}

  static fromConfig(config: ServerConfig): TripMutationCache {
    return new TripMutationCache((tripId) => new ShareDbClient(config, tripId));
  }

  async getSnapshot(tripId: string): Promise<unknown> {
    return (await this.ensureEntry(tripId)).snapshot;
  }

  /**
   * Plans and submits one change under a per-trip lock, so the plan always
   * sees the latest snapshot and one tool call sends exactly one op batch.
   * Retries only when Wanderlog confirms the op was not applied.
   */
  async edit<T>(tripId: string, plan: EditPlan<T>): Promise<T> {
    return this.withSubmitQueue(tripId, async () => {
      for (let attempt = 1; ; attempt += 1) {
        const entry = await this.ensureEntry(tripId);
        const { ops, result } = plan(entry.snapshot);
        if (ops.length === 0) {
          return result;
        }
        try {
          await entry.client.submit(ops);
          entry.snapshot = applyJson0(entry.snapshot, ops);
          return result;
        } catch (error) {
          // The live document may now differ from the cached copy; re-subscribe on next use.
          this.evict(tripId, entry.client);
          if (!isNotApplied(error)) {
            throw error;
          }
          if (attempt > MAX_NOT_APPLIED_RETRIES) {
            throw new Error(
              `Wanderlog did not apply the change after ${attempt} attempts (${error.message}). Check the trip with wanderlog_get_trip and try again.`,
            );
          }
        }
      }
    });
  }

  private async ensureEntry(tripId: string): Promise<CacheEntry> {
    const existing = this.entries.get(tripId);
    if (existing) {
      return existing;
    }

    const pending = this.subscriptions.get(tripId);
    if (pending) {
      return pending;
    }

    const subscription = this.subscribeAndCache(tripId);
    this.subscriptions.set(tripId, subscription);
    try {
      return await subscription;
    } finally {
      this.subscriptions.delete(tripId);
    }
  }

  private async subscribeAndCache(tripId: string): Promise<CacheEntry> {
    const client = this.clientFactory(tripId);
    let snapshot: unknown;
    try {
      const subscription = await client.subscribe();
      snapshot = subscription.snapshot;
    } catch (error) {
      client.close();
      throw error;
    }

    const entry: CacheEntry = { client, snapshot };
    this.entries.set(tripId, entry);

    client.onRemoteOp((ops) => {
      const current = this.entries.get(tripId);
      if (current?.client !== client) {
        return;
      }
      try {
        current.snapshot = applyJson0(current.snapshot, ops);
      } catch {
        // Runs inside the websocket message handler, where a throw would crash the server.
        this.evict(tripId, client);
      }
    });
    client.onClose(() => {
      if (this.entries.get(tripId)?.client === client) {
        this.entries.delete(tripId);
      }
    });

    return entry;
  }

  private evict(tripId: string, client: TripMutationClient): void {
    if (this.entries.get(tripId)?.client === client) {
      this.entries.delete(tripId);
    }
    client.close();
  }

  private async withSubmitQueue<T>(
    tripId: string,
    submit: () => Promise<T>,
  ): Promise<T> {
    const previous = this.submitQueues.get(tripId) ?? Promise.resolve();
    const next = previous.then(submit, submit);
    this.submitQueues.set(
      tripId,
      next.catch(() => undefined),
    );
    return next;
  }
}

function isNotApplied(error: unknown): error is ShareDbError {
  return (
    error instanceof ShareDbError && error.code === "ERR_OT_OP_NOT_APPLIED"
  );
}
