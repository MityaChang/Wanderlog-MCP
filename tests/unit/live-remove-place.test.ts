import { describe, expect, it } from "vitest";

import { createLiveClient } from "../helpers/live-trip.js";
import { registerTools } from "../helpers/tools.js";

describe("live remove place tools", () => {
  it("removes a uniquely matched place with one ld operation", async () => {
    const placeBlock = { type: "place", place: { name: "Tokyo Station" } };
    const { client, mutationClient } = createLiveClient({
      title: "Japan Golden Route",
      itinerary: {
        sections: [
          {
            mode: "dayPlan",
            date: "2026-04-01",
            blocks: [placeBlock],
          },
        ],
      },
    });

    await expect(
      client.removePlace({
        tripId: "trip-key",
        place: "Tokyo Station",
      }),
    ).resolves.toMatchObject({
      tripId: "trip-key",
      message: expect.stringContaining("Tokyo Station"),
    });

    expect(mutationClient.submitted).toEqual([
      [
        {
          p: ["itinerary", "sections", 0, "blocks", 0],
          ld: placeBlock,
        },
      ],
    ]);
  });

  it("removes the correct duplicate via ordinal selection", async () => {
    const block0 = { type: "place", place: { name: "Tsukiji Market" } };
    const block1 = { type: "place", place: { name: "Tsukiji Market" } };
    const { client, mutationClient } = createLiveClient({
      title: "Japan Golden Route",
      itinerary: {
        sections: [
          {
            mode: "dayPlan",
            date: "2026-04-01",
            blocks: [block0, block1],
          },
        ],
      },
    });

    await expect(
      client.removePlace({
        tripId: "trip-key",
        place: "2nd Tsukiji Market",
      }),
    ).resolves.toMatchObject({ tripId: "trip-key" });

    expect(mutationClient.submitted).toEqual([
      [
        {
          p: ["itinerary", "sections", 0, "blocks", 1],
          ld: block1,
        },
      ],
    ]);
  });

  it("throws a clear error and submits no operation when place is not found", async () => {
    const { client, mutationClient } = createLiveClient({
      title: "Japan Golden Route",
      itinerary: {
        sections: [
          {
            mode: "dayPlan",
            date: "2026-04-01",
            blocks: [{ type: "place", place: { name: "Tokyo Station" } }],
          },
        ],
      },
    });

    await expect(
      client.removePlace({
        tripId: "trip-key",
        place: "Nonexistent Place",
      }),
    ).rejects.toThrow('No place matching "Nonexistent Place" found.');

    expect(mutationClient.submitted).toHaveLength(0);
  });

  it("throws a clear error listing candidates when multiple places match and submits no operation", async () => {
    const { client, mutationClient } = createLiveClient({
      title: "Japan Golden Route",
      itinerary: {
        sections: [
          {
            mode: "dayPlan",
            date: "2026-04-01",
            blocks: [
              { type: "place", place: { name: "Tokyo Station" } },
              { type: "place", place: { name: "Tokyo Station" } },
            ],
          },
        ],
      },
    });

    await expect(
      client.removePlace({
        tripId: "trip-key",
        place: "Tokyo Station",
      }),
    ).rejects.toThrow('Multiple places matching "Tokyo Station" found:');

    expect(mutationClient.submitted).toHaveLength(0);
  });

  it("registers wanderlog_remove_place and routes calls to client.removePlace", async () => {
    const { client, mutationClient } = createLiveClient({
      title: "Japan Golden Route",
      itinerary: {
        sections: [
          {
            mode: "dayPlan",
            date: "2026-04-01",
            blocks: [{ type: "place", place: { name: "Tokyo Station" } }],
          },
        ],
      },
    });
    const { handlers } = registerTools(client);

    expect(handlers.has("wanderlog_remove_place")).toBe(true);

    await handlers.get("wanderlog_remove_place")?.({
      tripId: "trip-key",
      place: "Tokyo Station",
    });

    expect(mutationClient.submitted).toHaveLength(1);
  });
});
