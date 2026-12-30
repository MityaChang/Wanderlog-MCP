import { applyJson0, type Json0Op } from "../ot/apply.js";
import { ShareDbClient } from "./sharedb.js";
import type { ServerConfig } from "../config.js";

export interface TripMutationClient {
  subscribe(): Promise<{ version: number; snapshot: unknown }>;
  submit(ops: Json0Op[]): Promise<void>;
  close(): void;
  onRemoteOp(listener: (ops: Json0Op[]) => void): void;
  onClose(listener: () => void): void;
}

export type TripMutationClientFactory = (tripId: string) => TripMutationClient;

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

  async submit(tripId: string, ops: Json0Op[]): Promise<unknown> {
    return this.withSubmitQueue(tripId, async () => {
      const entry = await this.ensureEntry(tripId);
      try {
        await entry.client.submit(ops);
        entry.snapshot = applyJson0(entry.snapshot, ops);
      } catch (error) {
        // The live document may now differ from the cached copy; re-subscribe on next use.
        this.evict(tripId, entry.client);
        throw error;
      }
      return entry.snapshot;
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
