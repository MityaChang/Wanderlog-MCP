import { describe, expect, it } from "vitest";

import { createLiveClient } from "../helpers/live-trip.js";

describe("live place add tools", () => {
  it("adds a place block to the requested day section", async () => {
    const { client, mutationClient } = createLiveClient({
      title: "Japan Golden Route",
      itinerary: {
        sections: [
          {
            mode: "dayPlan",
            date: "2026-04-01",
            blocks: [],
          },
        ],
      },
    });

    await expect(
      client.addPlace({
        tripId: "trip-key",
        day: "2026-04-01",
        place: "Tokyo Station",
        note: "Pick up bento before boarding.",
        startTime: "10:00",
        endTime: "11:00",
      }),
    ).resolves.toMatchObject({
      tripId: "trip-key",
      message: expect.stringContaining("Added Tokyo Station"),
    });

    expect(mutationClient.submitted).toMatchObject([
      [
        {
          p: ["itinerary", "sections", 0, "blocks", 0],
          li: {
            type: "place",
            place: { name: "Tokyo Station" },
            text: {
              ops: [{ insert: "Pick up bento before boarding.\n" }],
            },
            startTime: "10:00",
            endTime: "11:00",
          },
        },
      ],
    ]);
  });
});
