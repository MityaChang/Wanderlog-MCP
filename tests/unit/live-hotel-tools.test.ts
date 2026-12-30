import { describe, expect, it } from "vitest";

import { createLiveClient } from "../helpers/live-trip.js";
import { registerTools } from "../helpers/tools.js";

describe("live hotel tools", () => {
  it("appends a hotel place block to the first live day section", async () => {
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
      client.addHotel({
        tripId: "trip-key",
        hotel: "Grand Hyatt Tokyo",
        checkIn: "2026-04-01",
        checkOut: "2026-04-05",
      }),
    ).resolves.toMatchObject({
      tripId: "trip-key",
      message: expect.stringContaining("Grand Hyatt Tokyo"),
    });

    expect(mutationClient.submitted).toEqual([
      [
        {
          p: ["itinerary", "sections", 0, "blocks", 0],
          li: {
            type: "place",
            place: { name: "Grand Hyatt Tokyo" },
            hotel: { checkIn: "2026-04-01", checkOut: "2026-04-05" },
          },
        },
      ],
    ]);
  });

  it("rejects checkOut before checkIn", async () => {
    const { client } = createLiveClient({
      title: "Japan Golden Route",
      itinerary: {
        sections: [{ mode: "dayPlan", date: "2026-04-01", blocks: [] }],
      },
    });

    await expect(
      client.addHotel({
        tripId: "trip-key",
        hotel: "Grand Hyatt Tokyo",
        checkIn: "2026-04-05",
        checkOut: "2026-04-01",
      }),
    ).rejects.toThrow(/checkOut.*checkIn/i);
  });

  it("rejects checkOut equal to checkIn", async () => {
    const { client } = createLiveClient({
      title: "Japan Golden Route",
      itinerary: {
        sections: [{ mode: "dayPlan", date: "2026-04-01", blocks: [] }],
      },
    });

    await expect(
      client.addHotel({
        tripId: "trip-key",
        hotel: "Grand Hyatt Tokyo",
        checkIn: "2026-04-01",
        checkOut: "2026-04-01",
      }),
    ).rejects.toThrow(/checkOut.*checkIn/i);
  });

  it("routes wanderlog_add_hotel through the live client without creating a draft", async () => {
    let addedHotel: unknown = null;
    const { handlers } = registerTools({
      addHotel: async (input) => {
        addedHotel = input;
        return { tripId: "trip-key", message: "Added hotel." };
      },
    });

    const result = await handlers.get("wanderlog_add_hotel")?.({
      tripId: "trip-key",
      hotel: "Grand Hyatt Tokyo",
      checkIn: "2026-04-01",
      checkOut: "2026-04-05",
    });

    expect(addedHotel).toEqual({
      tripId: "trip-key",
      hotel: "Grand Hyatt Tokyo",
      checkIn: "2026-04-01",
      checkOut: "2026-04-05",
    });
    expect(result).toMatchObject({
      structuredContent: {
        result: { tripId: "trip-key", message: "Added hotel." },
      },
    });
  });
});
