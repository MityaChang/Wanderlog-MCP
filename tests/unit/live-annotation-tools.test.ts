import { describe, expect, it } from "vitest";

import { createLiveClient } from "../helpers/live-trip.js";
import { registerTools } from "../helpers/tools.js";

describe("live place annotation tools", () => {
  it("annotates one matching place with note and time ops", async () => {
    const { client, mutationClient } = createLiveClient({
      title: "Japan Golden Route",
      itinerary: {
        sections: [
          {
            mode: "dayPlan",
            date: "2026-04-01",
            blocks: [
              {
                type: "place",
                place: { name: "Tokyo Station" },
                startTime: "09:00",
              },
            ],
          },
        ],
      },
    });

    await expect(
      client.annotatePlace({
        tripId: "trip-key",
        place: "Tokyo Station",
        note: "Pick up bento before boarding.",
        startTime: "10:00",
        endTime: "11:00",
      }),
    ).resolves.toMatchObject({
      tripId: "trip-key",
      message: expect.stringContaining("Updated Tokyo Station"),
    });

    expect(mutationClient.submitted).toEqual([
      [
        {
          p: ["itinerary", "sections", 0, "blocks", 0, "text"],
          t: "rich-text",
          o: [{ insert: "Pick up bento before boarding.\n" }],
        },
        {
          p: ["itinerary", "sections", 0, "blocks", 0, "startTime"],
          oi: "10:00",
          od: "09:00",
        },
        {
          p: ["itinerary", "sections", 0, "blocks", 0, "endTime"],
          oi: "11:00",
        },
      ],
    ]);
  });

  it("resolves a compound day reference to annotate the correct duplicate place", async () => {
    // Two sections each have a "Central Station" — compound ref disambiguates.
    const { client, mutationClient } = createLiveClient({
      title: "Japan Trip",
      itinerary: {
        sections: [
          {
            mode: "dayPlan",
            date: "2026-04-01",
            heading: "Tokyo",
            blocks: [{ type: "place", place: { name: "Central Station" } }],
          },
          {
            mode: "dayPlan",
            date: "2026-04-02",
            heading: "Kyoto",
            blocks: [{ type: "place", place: { name: "Central Station" } }],
          },
        ],
      },
    });

    await expect(
      client.annotatePlace({
        tripId: "trip-key",
        place: "Central Station on day 2",
        note: "Arrive early.",
      }),
    ).resolves.toMatchObject({
      message: expect.stringContaining("Updated Central Station"),
    });

    // Must target section 1 (day 2), not section 0
    expect(mutationClient.submitted[0]?.[0]).toMatchObject({
      p: ["itinerary", "sections", 1, "blocks", 0, "text"],
    });
  });

  it("throws a clear error when no place matches the reference", async () => {
    const { client } = createLiveClient({
      title: "Japan Trip",
      itinerary: {
        sections: [
          {
            mode: "dayPlan",
            date: "2026-04-01",
            blocks: [{ type: "place", place: { name: "Tokyo Station" } }],
          },
        ],
      },
    });

    await expect(
      client.annotatePlace({
        tripId: "trip-key",
        place: "Nonexistent Place",
        note: "Note.",
      }),
    ).rejects.toThrow('No place matching "Nonexistent Place" found.');
  });

  it("throws a clear error listing candidates when multiple places match", async () => {
    const { client } = createLiveClient({
      title: "Japan Trip",
      itinerary: {
        sections: [
          {
            mode: "dayPlan",
            date: "2026-04-01",
            blocks: [
              { type: "place", place: { name: "Tokyo Station" } },
              { type: "place", place: { name: "Tokyo Station" } },
            ],
          },
        ],
      },
    });

    await expect(
      client.annotatePlace({
        tripId: "trip-key",
        place: "Tokyo Station",
        note: "Note.",
      }),
    ).rejects.toThrow("Multiple places matching");
  });

  it("registers live note and place annotation tools without changing remaining local draft wording", async () => {
    const { client } = createLiveClient({
      title: "Japan Golden Route",
      itinerary: { sections: [] },
    });
    const { handlers, definitions } = registerTools(client);

    expect(handlers.has("wanderlog_annotate_place")).toBe(true);
    expect(handlers.has("wanderlog_edit_note")).toBe(true);
    expect(handlers.has("wanderlog_remove_note")).toBe(true);
    expect(definitions.get("wanderlog_add_checklist")?.description).toBe(
      "Add a checklist to one live Wanderlog day section.",
    );
  });
});
