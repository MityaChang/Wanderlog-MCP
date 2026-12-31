import { describe, expect, it } from "vitest";

import { WanderlogClient } from "../../src/wanderlog/client.js";
import { TripMutationCache } from "../../src/wanderlog/trip-cache.js";
import {
  createLiveClient,
  FakeMutationClient,
  TEST_USER_ID,
} from "../helpers/live-trip.js";

const trip = {
  title: "Japan Golden Route",
  itinerary: {
    sections: [
      { type: "hotels", mode: "placeList", blocks: [] },
      { mode: "dayPlan", date: "2026-04-01", blocks: [] },
    ],
  },
};

const authored = {
  id: expect.any(Number),
  addedBy: { type: "user", userId: TEST_USER_ID },
  attachments: [],
};

function insertedBlock(submitted: unknown[][]): Record<string, unknown> {
  return (submitted.at(-1)![0] as { li: Record<string, unknown> }).li;
}

describe("new itinerary blocks", () => {
  it.each([
    [
      "note",
      (client: WanderlogClient) =>
        client.addNote({ tripId: "trip-key", text: "Note." }),
    ],
    [
      "place",
      (client: WanderlogClient) =>
        client.addPlace({ tripId: "trip-key", place: "Tokyo Station" }),
    ],
    [
      "hotel",
      (client: WanderlogClient) =>
        client.addHotel({
          tripId: "trip-key",
          hotel: "Park Hyatt",
          checkIn: "2026-04-01",
          checkOut: "2026-04-03",
        }),
    ],
    [
      "checklist",
      (client: WanderlogClient) =>
        client.addChecklist({ tripId: "trip-key", items: ["Passport"] }),
    ],
  ])("record who added the %s, with an id and attachments", async (_, add) => {
    const { client, mutationClient } = createLiveClient(trip);

    await add(client);

    const block = insertedBlock(mutationClient.submitted);
    expect(block).toMatchObject(authored);
    expect(Number.isInteger(block.id)).toBe(true);
    expect(block.id as number).toBeLessThan(1_000_000_000);
  });

  it("gives every checklist item its own id", async () => {
    const { client, mutationClient } = createLiveClient(trip);

    await client.addChecklist({ tripId: "trip-key", items: ["A", "B"] });

    const items = insertedBlock(mutationClient.submitted).items as Array<{
      id: unknown;
    }>;
    expect(items.map((item) => typeof item.id)).toEqual(["number", "number"]);
  });

  it("gives place blocks an empty note", async () => {
    const { client, mutationClient } = createLiveClient(trip);

    await client.addPlace({ tripId: "trip-key", place: "Tokyo Station" });

    expect(insertedBlock(mutationClient.submitted).text).toEqual({
      ops: [{ insert: "\n" }],
    });
  });

  it("looks up the signed-in user once", async () => {
    const urls: string[] = [];
    const client = new WanderlogClient(
      { wanderlogCookie: "s%3Asecret-cookie" },
      async (url) => {
        urls.push(url);
        return Response.json({ success: true, user: { id: 7 } });
      },
      new TripMutationCache(() => new FakeMutationClient(trip)),
    );

    await client.addNote({ tripId: "trip-key", text: "One." });
    await client.addNote({ tripId: "trip-key", text: "Two." });

    expect(urls).toEqual(["https://wanderlog.com/api/user"]);
  });

  it("refuses to write when Wanderlog returns no signed-in user", async () => {
    const mutationClient = new FakeMutationClient(trip);
    const client = new WanderlogClient(
      { wanderlogCookie: "s%3Asecret-cookie" },
      async () => Response.json({ success: true }),
      new TripMutationCache(() => mutationClient),
    );

    await expect(
      client.addNote({ tripId: "trip-key", text: "Note." }),
    ).rejects.toThrow(
      "Wanderlog did not return the signed-in user. Copy a fresh connect.sid cookie into WANDERLOG_COOKIE and restart the server.",
    );
    expect(mutationClient.submitted).toEqual([]);
  });
});
