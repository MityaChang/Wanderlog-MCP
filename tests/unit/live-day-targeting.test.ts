import { describe, expect, it } from "vitest";

import { createLiveClient } from "../helpers/live-trip.js";

function createTrip(): unknown {
  return {
    title: "Japan Golden Route",
    itinerary: {
      sections: [
        { mode: "placeList", heading: "Places to visit", blocks: [] },
        { mode: "dayPlan", date: "2026-04-01", heading: "Tokyo", blocks: [] },
        { mode: "dayPlan", date: "2026-04-02", heading: "Nikko", blocks: [] },
        { mode: "dayPlan", date: "2026-04-03", heading: "", blocks: [] },
      ],
    },
  };
}

function targetSection(ops: unknown): unknown {
  return (ops as Array<{ p: unknown[] }>)[0]?.p[2];
}

describe("live day targeting", () => {
  it.each([
    ["day 2", 2],
    ["Day 3", 3],
    ["2026-04-02", 2],
    ["nikko", 2],
  ])("resolves %s to itinerary section %i", async (day, sectionIndex) => {
    const { client, mutationClient } = createLiveClient(createTrip());

    await client.addNote({ tripId: "trip-key", day, text: "Note." });

    expect(targetSection(mutationClient.submitted[0])).toBe(sectionIndex);
  });

  it("adds places and checklists to day 2", async () => {
    const { client, mutationClient } = createLiveClient(createTrip());

    await client.addPlace({
      tripId: "trip-key",
      day: "day 2",
      place: "Toshogu",
    });
    await client.addChecklist({
      tripId: "trip-key",
      day: "day 2",
      items: ["Rail pass"],
    });

    expect(mutationClient.submitted.map(targetSection)).toEqual([2, 2]);
  });

  it("renames day 2", async () => {
    const { client, mutationClient } = createLiveClient(createTrip());

    await client.renameDay({
      tripId: "trip-key",
      day: "day 2",
      heading: "Lakes",
    });

    expect(mutationClient.submitted[0]).toEqual([
      {
        p: ["itinerary", "sections", 2, "heading"],
        od: "Nikko",
        oi: "Lakes",
      },
    ]);
  });

  it("rejects a day beyond the trip", async () => {
    const { client } = createLiveClient(createTrip());

    await expect(
      client.addNote({ tripId: "trip-key", day: "day 4", text: "Note." }),
    ).rejects.toThrow('No day matching "day 4" found.');
  });
});
