import { describe, expect, it } from "vitest";

import { createLiveClient } from "../helpers/live-trip.js";

function createTrip(): unknown {
  return {
    title: "Japan Golden Route",
    itinerary: {
      sections: [
        { mode: "placeList", type: "textOnly", heading: "Notes", blocks: [] },
        {
          mode: "placeList",
          type: "normal",
          heading: "Places to visit",
          blocks: [{ id: 1, type: "place", place: { name: "Senso-ji" } }],
        },
        { mode: "placeList", type: "normal", heading: "Food", blocks: [] },
        { mode: "dayPlan", date: "2026-04-01", heading: "", blocks: [] },
      ],
    },
  };
}

function target(submitted: unknown[][]): unknown[] {
  return (submitted[0]![0] as { p: unknown[] }).p;
}

describe("adding to a list section", () => {
  it("adds a place to the end of a named list", async () => {
    const { client, mutationClient } = createLiveClient(createTrip());

    const result = await client.addPlace({
      tripId: "trip-key",
      place: "Tokyo Tower",
      section: "places to visit",
    });

    expect(target(mutationClient.submitted)).toEqual([
      "itinerary",
      "sections",
      1,
      "blocks",
      1,
    ]);
    expect(result.message).toBe(
      'Added Tokyo Tower (Address of Tokyo Tower) to "Places to visit" in "Japan Golden Route".',
    );
  });

  it("adds notes and checklists to a list", async () => {
    const { client, mutationClient } = createLiveClient(createTrip());

    await client.addNote({ tripId: "trip-key", section: "Food", text: "Try" });
    await client.addChecklist({
      tripId: "trip-key",
      section: "Food",
      items: ["Book"],
    });

    expect(mutationClient.submitted.map((ops) => target([ops]))).toEqual([
      ["itinerary", "sections", 2, "blocks", 0],
      ["itinerary", "sections", 2, "blocks", 1],
    ]);
  });

  it("rejects day and section together", async () => {
    const { client, mutationClient } = createLiveClient(createTrip());

    await expect(
      client.addNote({
        tripId: "trip-key",
        day: "day 1",
        section: "Food",
        text: "Try",
      }),
    ).rejects.toThrow("Pass either day or section, not both.");
    expect(mutationClient.submitted).toEqual([]);
  });

  it("refuses the free-text Notes section", async () => {
    const { client } = createLiveClient(createTrip());

    await expect(
      client.addNote({ tripId: "trip-key", section: "Notes", text: "Try" }),
    ).rejects.toThrow(
      'The "Notes" section holds free text only. Add to a day or another list instead.',
    );
  });
});
