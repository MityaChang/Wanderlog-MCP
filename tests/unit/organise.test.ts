import { describe, expect, it } from "vitest";

import { createLiveClient } from "../helpers/live-trip.js";

const place = (id: number, name: string) => ({
  id,
  type: "place",
  place: { name },
});
const louvre = place(1, "Louvre");
const orsay = place(2, "Musee d'Orsay");
const tower = place(3, "Eiffel Tower");
const crepes = place(4, "Crepe stand");

function createTrip(): unknown {
  return {
    title: "Paris Weekend",
    itinerary: {
      sections: [
        { mode: "placeList", type: "textOnly", heading: "Notes", blocks: [] },
        {
          mode: "placeList",
          type: "normal",
          heading: "Places to visit",
          blocks: [],
        },
        { mode: "placeList", type: "normal", heading: "Food", blocks: [crepes] },
        { mode: "placeList", type: "normal", heading: "Shopping", blocks: [] },
        {
          mode: "dayPlan",
          type: "normal",
          date: "2026-04-01",
          blocks: [louvre, orsay, tower],
        },
        { mode: "dayPlan", type: "normal", date: "2026-04-02", blocks: [] },
      ],
    },
  };
}

describe("move place", () => {
  it("reorders a place within its day with one move op", async () => {
    const { client, mutationClient } = createLiveClient(createTrip());

    const result = await client.movePlace({
      tripId: "trip-key",
      place: "Eiffel Tower",
      position: 1,
    });

    expect(mutationClient.submitted).toEqual([
      [{ p: ["itinerary", "sections", 4, "blocks", 2], lm: 0 }],
    ]);
    expect(result.message).toBe(
      'Moved Eiffel Tower to position 1 of day 2026-04-01 in "Paris Weekend".',
    );
  });

  it("moves a place to another day in one submit", async () => {
    const { client, mutationClient } = createLiveClient(createTrip());

    await client.movePlace({
      tripId: "trip-key",
      place: "Louvre",
      targetDay: "day 2",
    });

    expect(mutationClient.submitted).toEqual([
      [
        { p: ["itinerary", "sections", 4, "blocks", 0], ld: louvre },
        { p: ["itinerary", "sections", 5, "blocks", 0], li: louvre },
      ],
    ]);
  });

  it("moves a place into a list at a position", async () => {
    const { client, mutationClient } = createLiveClient(createTrip());

    const result = await client.movePlace({
      tripId: "trip-key",
      place: "Musee d'Orsay",
      targetSection: "Food",
      position: 1,
    });

    expect(mutationClient.submitted[0]).toEqual([
      { p: ["itinerary", "sections", 4, "blocks", 1], ld: orsay },
      { p: ["itinerary", "sections", 2, "blocks", 0], li: orsay },
    ]);
    expect(result.message).toBe(
      'Moved Musee d\'Orsay to position 1 of "Food" in "Paris Weekend".',
    );
  });

  it("puts a place past the end at the end", async () => {
    const { client, mutationClient } = createLiveClient(createTrip());

    await client.movePlace({
      tripId: "trip-key",
      place: "Louvre",
      position: 10,
    });

    expect(mutationClient.submitted[0]).toEqual([
      { p: ["itinerary", "sections", 4, "blocks", 0], lm: 2 },
    ]);
  });

  it("needs a target or a position", async () => {
    const { client, mutationClient } = createLiveClient(createTrip());

    await expect(
      client.movePlace({ tripId: "trip-key", place: "Louvre" }),
    ).rejects.toThrow("Pass targetDay, targetSection or position.");
    expect(mutationClient.submitted).toEqual([]);
  });
});

describe("reorder section", () => {
  it("moves a custom list among the custom lists", async () => {
    const { client, mutationClient } = createLiveClient(createTrip());

    const result = await client.reorderSection({
      tripId: "trip-key",
      section: "Shopping",
      position: 1,
    });

    expect(mutationClient.submitted).toEqual([
      [{ p: ["itinerary", "sections", 3], lm: 2 }],
    ]);
    expect(result.message).toBe(
      'Moved "Shopping" to position 1 of 2 custom lists in "Paris Weekend".',
    );
  });

  it.each([
    ["Places to visit", 'The "Places to visit" section cannot be moved'],
    ["Notes", 'The "Notes" section cannot be moved'],
  ])("refuses to move %s", async (section, message) => {
    const { client, mutationClient } = createLiveClient(createTrip());

    await expect(
      client.reorderSection({ tripId: "trip-key", section, position: 2 }),
    ).rejects.toThrow(message);
    expect(mutationClient.submitted).toEqual([]);
  });
});
