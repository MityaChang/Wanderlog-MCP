import { describe, expect, it } from "vitest";

import { createLiveClient } from "../helpers/live-trip.js";
import { registerTools } from "../helpers/tools.js";

const tokyoStation = { id: 1, type: "place", place: { name: "Tokyo Station" } };
const tsukiji1 = { id: 2, type: "place", place: { name: "Tsukiji Market" } };
const tsukiji2 = { id: 3, type: "place", place: { name: "Tsukiji Market" } };
const note = {
  id: 4,
  type: "note",
  text: { ops: [{ insert: "Book teamLab tickets\n" }] },
};
const checklist = {
  id: 5,
  type: "checklist",
  title: "Packing list",
  items: [],
};
const stationNote = {
  id: 6,
  type: "note",
  text: { ops: [{ insert: "Tokyo Station lockers are by exit 3\n" }] },
};

function createTrip(blocks: unknown[], listBlocks: unknown[] = []): unknown {
  return {
    title: "Japan Golden Route",
    itinerary: {
      sections: [
        {
          mode: "placeList",
          type: "normal",
          heading: "Places to visit",
          blocks: listBlocks,
        },
        { mode: "dayPlan", date: "2026-04-01", heading: "", blocks },
      ],
    },
  };
}

describe("remove item", () => {
  it.each([
    ["place", "Tokyo Station", tokyoStation, 'place "Tokyo Station"'],
    ["note", "teamLab", note, 'note "Book teamLab tickets"'],
    ["checklist", "packing", checklist, 'checklist "Packing list"'],
  ])("removes a %s with one delete op", async (_, item, block, label) => {
    const { client, mutationClient } = createLiveClient(
      createTrip([tokyoStation, note, checklist]),
    );

    const result = await client.removeItem({ tripId: "trip-key", item });

    const index = [tokyoStation, note, checklist].indexOf(block);
    expect(mutationClient.submitted).toEqual([
      [{ p: ["itinerary", "sections", 1, "blocks", index], ld: block }],
    ]);
    expect(result.message).toBe(
      `Removed ${label} from day 2026-04-01 in "Japan Golden Route".`,
    );
  });

  it("removes the right duplicate place by ordinal", async () => {
    const { client, mutationClient } = createLiveClient(
      createTrip([tsukiji1, tsukiji2]),
    );

    await client.removeItem({ tripId: "trip-key", item: "2nd Tsukiji Market" });

    expect(mutationClient.submitted).toEqual([
      [{ p: ["itinerary", "sections", 1, "blocks", 1], ld: tsukiji2 }],
    ]);
  });

  it("names where an item is when it sits in a list", async () => {
    const { client } = createLiveClient(createTrip([], [tokyoStation]));

    const result = await client.removeItem({
      tripId: "trip-key",
      item: "Tokyo Station",
    });

    expect(result.message).toBe(
      'Removed place "Tokyo Station" from "Places to visit" in "Japan Golden Route".',
    );
  });

  it("lists candidates across kinds when the reference is ambiguous", async () => {
    const { client, mutationClient } = createLiveClient(
      createTrip([tokyoStation, stationNote]),
    );

    await expect(
      client.removeItem({ tripId: "trip-key", item: "Tokyo Station" }),
    ).rejects.toThrow(
      'Multiple items match "Tokyo Station": place "Tokyo Station" on day 2026-04-01, note "Tokyo Station lockers are by exit 3" on day 2026-04-01. Pass kind, an ordinal like "2nd Tokyo Station", "on day N", or more of the text.',
    );
    expect(mutationClient.submitted).toEqual([]);
  });

  it("narrows by kind", async () => {
    const { client, mutationClient } = createLiveClient(
      createTrip([tokyoStation, stationNote]),
    );

    await client.removeItem({
      tripId: "trip-key",
      item: "Tokyo Station",
      kind: "note",
    });

    expect(mutationClient.submitted[0]![0]!.ld).toEqual(stationNote);
  });

  it.each([
    [
      undefined,
      'Nothing matching "Louvre" found. Use wanderlog_get_trip to see the places, notes and checklists in this trip.',
    ],
    [
      "place" as const,
      'No place matching "Louvre" found. Use wanderlog_get_trip to see the places in this trip.',
    ],
  ])("explains when nothing matches (kind %s)", async (kind, message) => {
    const { client, mutationClient } = createLiveClient(
      createTrip([tokyoStation]),
    );

    await expect(
      client.removeItem({ tripId: "trip-key", item: "Louvre", kind }),
    ).rejects.toThrow(message);
    expect(mutationClient.submitted).toEqual([]);
  });

  it("is registered as a destructive tool in place of remove_place and remove_note", async () => {
    const { client } = createLiveClient(createTrip([tokyoStation]));
    const { handlers, definitions } = registerTools(client);

    expect(handlers.has("wanderlog_remove_place")).toBe(false);
    expect(handlers.has("wanderlog_remove_note")).toBe(false);
    expect(
      definitions.get("wanderlog_remove_item")?.annotations?.destructiveHint,
    ).toBe(true);
  });
});
