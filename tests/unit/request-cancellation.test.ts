import { describe, expect, it } from "vitest";

import { WanderlogClient } from "../../src/wanderlog/client.js";
import { TripMutationCache } from "../../src/wanderlog/trip-cache.js";
import { FakeMutationClient } from "../helpers/live-trip.js";
import { registerTools } from "../helpers/tools.js";

describe("request cancellation", () => {
  it("aborts Wanderlog requests when the tool call's signal aborts", async () => {
    let signal: AbortSignal | null | undefined;
    const client = new WanderlogClient(
      { wanderlogCookie: "s%3Asecret-cookie" },
      async (_url, init) => {
        signal = init?.signal;
        return Response.json({ ownTripPlans: [] });
      },
    );
    const controller = new AbortController();

    await client.withSignal(controller.signal).listTrips();
    expect(signal?.aborted).toBe(false);
    controller.abort();

    expect(signal?.aborted).toBe(true);
  });

  it("shares the signed-in user lookup between scoped clients", async () => {
    const urls: string[] = [];
    const trip = {
      title: "Trip",
      itinerary: {
        sections: [{ mode: "dayPlan", date: "2026-04-01", blocks: [] }],
      },
    };
    const client = new WanderlogClient(
      { wanderlogCookie: "s%3Asecret-cookie" },
      async (url) => {
        urls.push(url);
        return Response.json({ success: true, user: { id: 7 } });
      },
      new TripMutationCache(() => new FakeMutationClient(trip)),
    );

    await client
      .withSignal(new AbortController().signal)
      .addNote({ tripId: "trip-key", text: "One." });
    await client
      .withSignal(new AbortController().signal)
      .addNote({ tripId: "trip-key", text: "Two." });

    expect(urls).toEqual(["https://wanderlog.com/api/user"]);
  });

  it("gives each tool call the request's signal", async () => {
    const signals: AbortSignal[] = [];
    const { handlers, requestSignal } = registerTools({
      withSignal(signal) {
        signals.push(signal);
        return this as WanderlogClient;
      },
      listTrips: async () => [],
    });

    await handlers.get("wanderlog_list_trips")?.({});

    expect(signals).toEqual([requestSignal]);
  });
});
