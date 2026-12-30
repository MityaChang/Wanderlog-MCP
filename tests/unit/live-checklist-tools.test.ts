import { describe, expect, it } from "vitest";

import { createLiveClient } from "../helpers/live-trip.js";
import { registerTools } from "../helpers/tools.js";

describe("live checklist tools", () => {
  it("adds a checklist block with default title to the requested day section", async () => {
    const { client, mutationClient } = createLiveClient({
      title: "Japan Golden Route",
      itinerary: {
        sections: [
          {
            mode: "dayPlan",
            date: "2026-04-01",
            blocks: [],
          },
        ],
      },
    });

    await expect(
      client.addChecklist({
        tripId: "trip-key",
        day: "2026-04-01",
        items: ["Passport", "Rail pass", "Adapter"],
      }),
    ).resolves.toMatchObject({
      tripId: "trip-key",
      message: expect.stringContaining("Added checklist"),
    });

    expect(mutationClient.submitted).toEqual([
      [
        {
          p: ["itinerary", "sections", 0, "blocks", 0],
          li: {
            type: "checklist",
            title: "Checklist",
            items: [
              { checked: false, text: { ops: [{ insert: "Passport\n" }] } },
              { checked: false, text: { ops: [{ insert: "Rail pass\n" }] } },
              { checked: false, text: { ops: [{ insert: "Adapter\n" }] } },
            ],
          },
        },
      ],
    ]);
  });

  it("preserves item order and uses the supplied title", async () => {
    const { client, mutationClient } = createLiveClient({
      title: "Japan Golden Route",
      itinerary: {
        sections: [
          {
            mode: "dayPlan",
            date: "2026-04-01",
            blocks: [
              { type: "note", text: { ops: [{ insert: "Existing note.\n" }] } },
            ],
          },
        ],
      },
    });

    await client.addChecklist({
      tripId: "trip-key",
      day: "2026-04-01",
      title: "Packing list",
      items: ["Camera", "Sunscreen"],
    });

    expect(mutationClient.submitted[0]).toEqual([
      {
        p: ["itinerary", "sections", 0, "blocks", 1],
        li: {
          type: "checklist",
          title: "Packing list",
          items: [
            { checked: false, text: { ops: [{ insert: "Camera\n" }] } },
            { checked: false, text: { ops: [{ insert: "Sunscreen\n" }] } },
          ],
        },
      },
    ]);
  });

  it("falls back to the first live day section when day is omitted", async () => {
    const { client, mutationClient } = createLiveClient({
      title: "Japan Golden Route",
      itinerary: {
        sections: [
          {
            mode: "dayPlan",
            date: "2026-04-01",
            blocks: [],
          },
          {
            mode: "dayPlan",
            date: "2026-04-02",
            blocks: [],
          },
        ],
      },
    });

    await client.addChecklist({
      tripId: "trip-key",
      items: ["Book taxi"],
    });

    expect(mutationClient.submitted[0]?.[0]?.p).toEqual([
      "itinerary",
      "sections",
      0,
      "blocks",
      0,
    ]);
  });

  it("routes wanderlog_add_checklist through client.addChecklist without creating a draft", async () => {
    let addedChecklist: unknown = null;
    const { handlers } = registerTools({
      addChecklist: async (input) => {
        addedChecklist = input;
        return { tripId: "trip-key", message: "Added checklist." };
      },
    });

    const result = await handlers.get("wanderlog_add_checklist")?.({
      tripId: "trip-key",
      items: ["Passport", "Adapter"],
      day: "day 1",
    });

    expect(addedChecklist).toEqual({
      tripId: "trip-key",
      items: ["Passport", "Adapter"],
      day: "day 1",
    });
    expect(result).toMatchObject({
      structuredContent: {
        result: { tripId: "trip-key", message: "Added checklist." },
      },
    });
  });
});
