import { describe, expect, it } from "vitest";

import { createLiveClient } from "../helpers/live-trip.js";

const item = (id: number, text: string, checked = false) => ({
  id,
  checked,
  text: { ops: [{ insert: `${text}\n` }] },
});

const packing = {
  id: 10,
  type: "checklist",
  title: "Packing",
  items: [
    item(1, "Passport"),
    item(2, "Charger", true),
    item(3, "Phone charger"),
  ],
};

function tripWith(...checklists: unknown[]) {
  return {
    title: "Japan Golden Route",
    itinerary: {
      sections: [
        { mode: "dayPlan", date: "2026-04-01", blocks: [{ type: "note" }] },
        { mode: "dayPlan", date: "2026-04-02", blocks: checklists },
      ],
    },
  };
}

const ITEMS = ["itinerary", "sections", 1, "blocks", 0, "items"];

describe("update checklist", () => {
  it("ticks, unticks, removes, adds and renames in one change", async () => {
    const { client, mutationClient } = createLiveClient(tripWith(packing));

    await expect(
      client.updateChecklist({
        tripId: "trip-key",
        check: ["passport"],
        uncheck: ["Charger"],
        remove: ["phone charger"],
        add: ["Rail pass"],
        title: "Bags",
      }),
    ).resolves.toMatchObject({
      message: expect.stringMatching(
        /Updated checklist "Bags".*checked 1, unchecked 1, removed 1, added 1/,
      ),
    });

    expect(mutationClient.submitted).toEqual([
      [
        { p: [...ITEMS, 0, "checked"], od: false, oi: true },
        { p: [...ITEMS, 1, "checked"], od: true, oi: false },
        { p: [...ITEMS, 2], ld: packing.items[2] },
        {
          p: [...ITEMS, 2],
          li: {
            id: expect.any(Number),
            checked: false,
            text: { ops: [{ insert: "Rail pass\n" }] },
          },
        },
        {
          p: ["itinerary", "sections", 1, "blocks", 0, "title"],
          od: "Packing",
          oi: "Bags",
        },
      ],
    ]);
  });

  it("picks the checklist by title when the trip has several", async () => {
    const tickets = {
      ...packing,
      id: 11,
      title: "Tickets",
      items: [item(4, "JR pass")],
    };
    const { client, mutationClient } = createLiveClient(
      tripWith(packing, tickets),
    );

    await expect(
      client.updateChecklist({ tripId: "trip-key", check: ["JR pass"] }),
    ).rejects.toThrow(/"Packing".*"Tickets".*checklist/);

    await client.updateChecklist({
      tripId: "trip-key",
      checklist: "tickets",
      check: ["JR pass"],
    });
    expect(mutationClient.submitted[0]).toEqual([
      {
        p: ["itinerary", "sections", 1, "blocks", 1, "items", 0, "checked"],
        od: false,
        oi: true,
      },
    ]);
  });

  it("asks for the full text when an item reference is ambiguous", async () => {
    const { client } = createLiveClient(
      tripWith({ ...packing, items: [...packing.items, item(5, "Passport")] }),
    );

    await expect(
      client.updateChecklist({ tripId: "trip-key", remove: ["charg"] }),
    ).rejects.toThrow(/"charg" matches "Charger", "Phone charger"/);
    await expect(
      client.updateChecklist({ tripId: "trip-key", check: ["passport"] }),
    ).rejects.toThrow(/"passport" appears 2 times.*Wanderlog app/);
  });

  it("rejects an update with nothing to change", async () => {
    const { client } = createLiveClient(tripWith(packing));

    await expect(
      client.updateChecklist({ tripId: "trip-key" }),
    ).rejects.toThrow(/check, uncheck, add, remove or title/);
  });
});
