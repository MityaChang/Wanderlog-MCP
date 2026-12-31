import { describe, expect, it } from "vitest";

import { applyJson0 } from "../../src/ot/apply.js";
import { createLiveClient } from "../helpers/live-trip.js";

const stop = (name: string, startTime?: string) => ({
  type: "place",
  place: { name },
  ...(startTime && { startTime }),
});
const note = { type: "note", text: { ops: [{ insert: "Lunch break\n" }] } };

function createTrip(blocks: unknown[]): unknown {
  return {
    title: "Paris Weekend",
    itinerary: {
      sections: [{ mode: "dayPlan", date: "2026-04-01", blocks }],
    },
  };
}

function dayOrder(snapshot: unknown): string[] {
  type Block = { place?: { name: string } };
  const trip = snapshot as {
    itinerary: { sections: Array<{ blocks: Block[] }> };
  };
  return trip.itinerary.sections[0]!.blocks.map(
    (block) => block.place?.name ?? "note",
  );
}

describe("sort day", () => {
  it("sorts timed stops by start time and keeps untimed slots", async () => {
    const trip = createTrip([
      stop("Louvre", "10:00"),
      note,
      stop("Bakery", "09:00"),
      stop("Seine walk"),
      stop("Cafe", "08:30"),
    ]);
    const { client, mutationClient } = createLiveClient(trip);

    const result = await client.sortDay({ tripId: "trip-key", day: "day 1" });

    expect(mutationClient.submitted).toHaveLength(1);
    expect(dayOrder(applyJson0(trip, mutationClient.submitted[0]!))).toEqual([
      "Cafe",
      "note",
      "Bakery",
      "Seine walk",
      "Louvre",
    ]);
    expect(result.message).toBe(
      'Sorted 3 timed stops on day 2026-04-01 in "Paris Weekend".',
    );
  });

  it("does nothing when the day is already in time order", async () => {
    const { client, mutationClient } = createLiveClient(
      createTrip([
        stop("Cafe", "08:30"),
        stop("Seine walk"),
        stop("Louvre", "10:00"),
      ]),
    );

    const result = await client.sortDay({ tripId: "trip-key", day: "day 1" });

    expect(mutationClient.submitted).toEqual([]);
    expect(result.message).toBe(
      'Day 2026-04-01 is already in start-time order in "Paris Weekend".',
    );
  });
});
