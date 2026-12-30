import type { Json0Op } from "../../src/ot/apply.js";
import { WanderlogClient } from "../../src/wanderlog/client.js";
import { TripMutationCache } from "../../src/wanderlog/trip-cache.js";

export class FakeMutationClient {
  readonly submitted: Json0Op[][] = [];

  constructor(private snapshot: unknown) {}

  async subscribe(): Promise<{ version: number; snapshot: unknown }> {
    return { version: 1, snapshot: this.snapshot };
  }

  async submit(ops: Json0Op[]): Promise<void> {
    this.submitted.push(ops);
  }

  close(): void {}

  onRemoteOp(): void {}

  onClose(): void {}
}

export function createLiveClient(snapshot: unknown): {
  client: WanderlogClient;
  mutationClient: FakeMutationClient;
} {
  const mutationClient = new FakeMutationClient(snapshot);
  const cache = new TripMutationCache(() => mutationClient);
  const client = new WanderlogClient(
    { wanderlogCookie: "s%3Asecret-cookie" },
    fetch,
    cache,
  );

  return { client, mutationClient };
}
