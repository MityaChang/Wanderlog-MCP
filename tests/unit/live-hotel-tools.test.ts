import { describe, expect, it } from "vitest";

import { createLiveClient } from "../helpers/live-trip.js";
import { registerTools } from "../helpers/tools.js";

describe("live hotel tools", () => {
  it("creates the hotels section after Notes and flights", async () => {
    const { client, mutationClient } = createLiveClient({
      title: "Japan Golden Route",
      itinerary: {
        sections: [
          { type: "textOnly", mode: "placeList", blocks: [] },
          { type: "flights", mode: "placeList", blocks: [] },
          { type: "transit", mode: "placeList", blocks: [] },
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
      message: expect.stringMatching(/Grand Hyatt Tokyo.*Hotels and lodging/),
    });

    expect(mutationClient.submitted).toMatchObject([
      [
        {
          p: ["itinerary", "sections", 2],
          li: {
            type: "hotels",
            mode: "placeList",
            heading: "Hotels and lodging",
            placeMarkerIcon: "bed",
            placeMarkerColor: "#7045af",
            id: expect.any(Number),
            text: { ops: [{ insert: "\n" }] },
            blocks: [
              {
                type: "place",
                place: { name: "Grand Hyatt Tokyo" },
                hotel: {
                  checkIn: "2026-04-01",
                  checkOut: "2026-04-05",
                  travelerNames: [],
                  confirmationNumber: null,
                },
              },
            ],
          },
        },
      ],
    ]);
  });

  it("appends to the trip's existing hotels section", async () => {
    const { client, mutationClient } = createLiveClient({
      title: "Japan Golden Route",
      itinerary: {
        sections: [
          {
            type: "hotels",
            mode: "placeList",
            heading: "酒店和住宿",
            blocks: [{ id: 1, type: "place" }],
          },
          { mode: "dayPlan", date: "2026-04-01", blocks: [] },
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
    ).resolves.toMatchObject({ message: expect.stringContaining("酒店和住宿") });

    expect(mutationClient.submitted).toMatchObject([
      [
        {
          p: ["itinerary", "sections", 0, "blocks", 1],
          li: { type: "place", hotel: { checkIn: "2026-04-01" } },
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

  it("routes wanderlog_add_hotel through the live client", async () => {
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
