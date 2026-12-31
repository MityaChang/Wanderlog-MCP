import { describe, expect, it } from "vitest";

import { createLiveClient } from "../helpers/live-trip.js";

function note(text: string): unknown {
  return { type: "note", text: { ops: [{ insert: `${text}\n` }] } };
}

function createTrip(): unknown {
  return {
    title: "Japan Golden Route",
    itinerary: {
      sections: [
        {
          mode: "dayPlan",
          date: "2026-04-01",
          heading: "Tokyo",
          blocks: [note("Book train seats"), note("Booking ref ABC123")],
        },
        { mode: "dayPlan", date: "2026-04-02", heading: "Tokyo", blocks: [] },
      ],
      budget: {
        expenses: [
          {
            description: "Taxi to hotel",
            date: "2026-04-01",
            amount: { amount: 20, currencyCode: "USD" },
          },
          {
            description: "Taxi to station",
            date: "2026-04-02",
            amount: { amount: 15, currencyCode: "USD" },
          },
        ],
      },
    },
  };
}

describe("actionable lookup errors", () => {
  it("lists the matching notes when a note reference is ambiguous", async () => {
    const { client } = createLiveClient(createTrip());

    await expect(
      client.editNote({
        tripId: "trip-key",
        oldText: "book",
        newText: "x",
      }),
    ).rejects.toThrow(
      'Multiple notes match "book": "Book train seats", "Booking ref ABC123". Use more of the note\'s text.',
    );
  });

  it("lists the matching expenses when an expense reference is ambiguous", async () => {
    const { client } = createLiveClient(createTrip());

    await expect(
      client.removeExpense({ tripId: "trip-key", description: "taxi" }),
    ).rejects.toThrow(
      'Multiple expenses match "taxi": Taxi to hotel (2026-04-01, 20 USD), Taxi to station (2026-04-02, 15 USD). Add date, amount or currency to pick one.',
    );
  });

  it("lists the matching dates when a day heading is ambiguous", async () => {
    const { client } = createLiveClient(createTrip());

    await expect(
      client.addNote({ tripId: "trip-key", day: "tokyo", text: "Note." }),
    ).rejects.toThrow(
      'Multiple days match "tokyo": 2026-04-01, 2026-04-02. Use "day N" or the date instead.',
    );
  });

  it.each([
    [
      "place",
      (client: ReturnType<typeof createLiveClient>["client"]) =>
        client.annotatePlace({
          tripId: "trip-key",
          place: "Louvre",
          note: "x",
        }),
      'No place matching "Louvre" found. Use wanderlog_get_trip to see the places in this trip.',
    ],
    [
      "note",
      (client: ReturnType<typeof createLiveClient>["client"]) =>
        client.editNote({
          tripId: "trip-key",
          oldText: "passport",
          newText: "x",
        }),
      'No note matching "passport" found. Use wanderlog_get_trip to see the notes in this trip.',
    ],
    [
      "day",
      (client: ReturnType<typeof createLiveClient>["client"]) =>
        client.addNote({ tripId: "trip-key", day: "day 9", text: "Note." }),
      'No day matching "day 9" found. Use wanderlog_get_trip to see this trip\'s days.',
    ],
    [
      "expense",
      (client: ReturnType<typeof createLiveClient>["client"]) =>
        client.removeExpense({ tripId: "trip-key", description: "sushi" }),
      'No expense matching "sushi" found. Use wanderlog_list_expenses to see this trip\'s expenses.',
    ],
  ])("points to a lookup tool when no %s matches", async (_, call, message) => {
    const { client } = createLiveClient(createTrip());

    await expect(call(client)).rejects.toThrow(message);
  });
});
