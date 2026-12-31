import { describe, expect, it } from "vitest";

import { createLiveClient, TRIP_GEO } from "../helpers/live-trip.js";

function stop(id: number, title: string, dateTime: string, text = "") {
  return {
    type: "confirmed",
    id,
    dateTime,
    title,
    place: { name: title, place_id: `place:${title}` },
    text: { ops: [{ insert: text }] },
    media: [],
    sourceStopId: null,
  };
}

const STOPS = [
  stop(1, "Senso-ji", "2026-04-01T10:00:00+09:00", "Early, before the crowds."),
  stop(2, "Shibuya Crossing", "2026-04-03T18:00:00+09:00"),
];

function tripWithJournal(stops: unknown[] = STOPS) {
  return {
    title: "Japan Golden Route",
    itinerary: { sections: [], journal: { stops, summary: "Spring trip" } },
  };
}

function restRoute(placeMetadata: unknown[]) {
  return {
    "/api/tripPlans/": () => ({
      success: true,
      tripPlan: { id: 1, key: "trip-key", ...tripWithJournal() },
      resources: { geo: TRIP_GEO, placeMetadata },
    }),
  };
}

const TOKYO = [{ placeId: "place:Senso-ji", utcOffset: 540 }];

describe("journal tools", () => {
  it("lists journal stops with date, time and text", async () => {
    const { client } = createLiveClient(tripWithJournal(), restRoute(TOKYO));

    await expect(client.listJournal("trip-key")).resolves.toEqual({
      summary: "Spring trip",
      stops: [
        {
          index: 1,
          title: "Senso-ji",
          date: "2026-04-01",
          time: "10:00",
          place: "Senso-ji",
          text: "Early, before the crowds.",
        },
        {
          index: 2,
          title: "Shibuya Crossing",
          date: "2026-04-03",
          time: "18:00",
          place: "Shibuya Crossing",
          text: "",
        },
      ],
    });
  });

  it("adds a stop in date order with the destination's offset", async () => {
    const { client, mutationClient } = createLiveClient(
      tripWithJournal(),
      restRoute(TOKYO),
    );

    await expect(
      client.addJournalStop({
        tripId: "trip-key",
        place: "Meiji Shrine",
        date: "2026-04-02",
        text: "Quiet morning walk.",
      }),
    ).resolves.toMatchObject({
      message: expect.stringContaining("Meiji Shrine"),
    });

    expect(mutationClient.submitted).toEqual([
      [
        {
          p: ["itinerary", "journal", "stops", 1],
          li: {
            type: "confirmed",
            id: expect.any(Number),
            dateTime: "2026-04-02T10:00:00+09:00",
            title: "Meiji Shrine",
            place: {
              name: "Meiji Shrine",
              place_id: "place:Meiji Shrine",
              geometry: { location: { lat: 35.68, lng: 139.76 } },
            },
            text: { ops: [{ insert: "Quiet morning walk." }] },
            media: [],
            sourceStopId: null,
          },
        },
      ],
    ]);
  });

  it("stores the time as UTC when the trip has no timezone data", async () => {
    const { client, mutationClient } = createLiveClient(
      tripWithJournal([]),
      restRoute([]),
    );

    await client.addJournalStop({
      tripId: "trip-key",
      place: "Meiji Shrine",
      date: "2026-04-02",
      time: "08:30",
    });

    expect(mutationClient.submitted[0]?.[0]).toMatchObject({
      p: ["itinerary", "journal", "stops", 0],
      li: {
        dateTime: "2026-04-02T08:30:00+00:00",
        text: { ops: [{ insert: "" }] },
      },
    });
  });

  it("edits a stop in place, keeping its timezone", async () => {
    const { client, mutationClient } = createLiveClient(
      tripWithJournal(),
      restRoute(TOKYO),
    );

    await client.editJournalStop({
      tripId: "trip-key",
      stop: "senso",
      time: "07:30",
      text: "Sunrise.",
    });

    expect(mutationClient.submitted).toEqual([
      [
        { p: ["itinerary", "journal", "stops", 0], ld: STOPS[0] },
        {
          p: ["itinerary", "journal", "stops", 0],
          li: {
            ...STOPS[0],
            dateTime: "2026-04-01T07:30:00+09:00",
            text: { ops: [{ insert: "Sunrise." }] },
          },
        },
      ],
    ]);
  });

  it("moves an edited stop to keep the journal in date order", async () => {
    const { client, mutationClient } = createLiveClient(
      tripWithJournal(),
      restRoute(TOKYO),
    );

    await client.editJournalStop({
      tripId: "trip-key",
      stop: "Senso-ji",
      date: "2026-04-05",
    });

    expect(mutationClient.submitted[0]?.[1]).toMatchObject({
      p: ["itinerary", "journal", "stops", 1],
      li: { id: 1, dateTime: "2026-04-05T10:00:00+09:00" },
    });
  });

  it("rejects an edit with nothing to change", async () => {
    const { client } = createLiveClient(tripWithJournal(), restRoute(TOKYO));

    await expect(
      client.editJournalStop({ tripId: "trip-key", stop: "Senso-ji" }),
    ).rejects.toThrow(/title, date, time or text/);
  });

  it("removes one stop and asks to disambiguate repeated titles", async () => {
    const repeated = [
      ...STOPS,
      stop(3, "Senso-ji", "2026-04-04T20:00:00+09:00"),
    ];
    const { client, mutationClient } = createLiveClient(
      tripWithJournal(repeated),
      restRoute(TOKYO),
    );

    await expect(
      client.removeJournalStop({ tripId: "trip-key", stop: "Senso-ji" }),
    ).rejects.toThrow(/2026-04-01 10:00.*2026-04-04 20:00.*stopDate/);

    await client.removeJournalStop({
      tripId: "trip-key",
      stop: "Senso-ji",
      stopDate: "2026-04-04",
    });
    expect(mutationClient.submitted).toEqual([
      [{ p: ["itinerary", "journal", "stops", 2], ld: repeated[2] }],
    ]);
  });
});
