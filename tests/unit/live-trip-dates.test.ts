import { describe, expect, it } from "vitest";

import { createLiveClient } from "../helpers/live-trip.js";
import { registerTools } from "../helpers/tools.js";

function createTrip(): unknown {
  return {
    title: "Japan Golden Route",
    startDate: "2026-04-01",
    endDate: "2026-04-02",
    days: 2,
    itinerary: {
      sections: [
        {
          id: 1001,
          mode: "dayPlan",
          heading: "Tokyo Arrival",
          date: "2026-04-01",
          blocks: [],
        },
        {
          id: 1002,
          mode: "dayPlan",
          heading: "Kyoto",
          date: "2026-04-02",
          blocks: [
            {
              type: "place",
              place: { name: "Fushimi Inari" },
            },
          ],
        },
      ],
    },
  };
}

describe("live trip date tools", () => {
  it("extends a trip date range by adding empty day sections and top-level dates", async () => {
    const { client, mutationClient } = createLiveClient(createTrip());

    await expect(
      client.updateTripDates({
        tripId: "trip-key",
        startDate: "2026-04-01",
        endDate: "2026-04-03",
      }),
    ).resolves.toMatchObject({
      tripId: "trip-key",
      message: expect.stringContaining("Updated trip dates"),
    });

    expect(mutationClient.submitted[0]).toEqual([
      {
        p: ["itinerary", "sections", 2],
        li: expect.objectContaining({
          mode: "dayPlan",
          heading: "",
          date: "2026-04-03",
          blocks: [],
        }),
      },
      {
        p: ["endDate"],
        od: "2026-04-02",
        oi: "2026-04-03",
      },
      {
        p: ["days"],
        od: 2,
        oi: 3,
      },
    ]);
  });

  it("refuses to shorten a trip when removed days contain blocks unless forced", async () => {
    const { client, mutationClient } = createLiveClient(createTrip());

    await expect(
      client.updateTripDates({
        tripId: "trip-key",
        startDate: "2026-04-01",
        endDate: "2026-04-01",
      }),
    ).rejects.toThrow(/would delete content/);

    expect(mutationClient.submitted).toHaveLength(0);
  });

  it("shortens a trip with force by deleting removed day sections", async () => {
    const trip = createTrip() as { itinerary: { sections: unknown[] } };
    const removedSection = trip.itinerary.sections[1];
    const { client, mutationClient } = createLiveClient(trip);

    await expect(
      client.updateTripDates({
        tripId: "trip-key",
        startDate: "2026-04-01",
        endDate: "2026-04-01",
        force: true,
      }),
    ).resolves.toMatchObject({
      tripId: "trip-key",
      message: expect.stringContaining("Updated trip dates"),
    });

    expect(mutationClient.submitted[0]).toEqual([
      {
        p: ["itinerary", "sections", 1],
        ld: removedSection,
      },
      {
        p: ["endDate"],
        od: "2026-04-02",
        oi: "2026-04-01",
      },
      {
        p: ["days"],
        od: 2,
        oi: 1,
      },
    ]);
  });

  it("renames one day section heading", async () => {
    const { client, mutationClient } = createLiveClient(createTrip());

    await expect(
      client.renameDay({
        tripId: "trip-key",
        day: "2026-04-02",
        heading: "Kyoto Temples",
      }),
    ).resolves.toMatchObject({
      tripId: "trip-key",
      message: expect.stringContaining("Renamed day"),
    });

    expect(mutationClient.submitted).toEqual([
      [
        {
          p: ["itinerary", "sections", 1, "heading"],
          od: "Kyoto",
          oi: "Kyoto Temples",
        },
      ],
    ]);
  });

  it("registers live trip date and day-name tools", () => {
    const { client } = createLiveClient(createTrip());
    const { handlers } = registerTools(client);

    expect(handlers.has("wanderlog_update_trip_dates")).toBe(true);
    expect(handlers.has("wanderlog_rename_day")).toBe(true);
  });
});
