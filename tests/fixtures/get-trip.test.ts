import { describe, expect, it } from "vitest";

import response from "./get-trip-response.json" with { type: "json" };
import { mapTripDetail } from "../../src/wanderlog/client.js";

const day1 = {
  day: 1,
  date: "2026-04-01",
  title: "Tokyo Arrival",
  items: [
    {
      type: "place",
      title: "Tokyo Station",
      note: "Pick up rail pass.",
      startTime: "10:00",
      endTime: "11:00",
    },
    {
      type: "note",
      title: "Use the airport express into the city.",
      note: null,
      startTime: null,
      endTime: null,
    },
    {
      type: "hotel",
      title: "Park Hyatt Tokyo",
      note: "Check-in 2026-04-01, check-out 2026-04-03",
      startTime: null,
      endTime: null,
    },
    {
      type: "checklist",
      title: "Before leaving",
      note: "☑ Passport; ☐ Adapter",
      startTime: null,
      endTime: null,
    },
  ],
};

const day2 = { day: 2, date: "2026-04-02", title: null, items: [] };

describe("mapTripDetail", () => {
  it("maps a Wanderlog tripPlan response", () => {
    expect(mapTripDetail(response)).toEqual({
      id: "japan-trip-key",
      title: "Japan Golden Route",
      destination: "Tokyo, Japan",
      startDate: "2026-04-01",
      endDate: "2026-04-02",
      url: "https://wanderlog.com/view/japan-trip-key",
      forwardingEmail: "trip+12345@wanderlog.com",
      days: [day1, day2],
      lists: [
        {
          title: "Notes",
          items: [
            {
              type: "note",
              title: "Bring the JR pass.",
              note: null,
              startTime: null,
              endTime: null,
            },
          ],
        },
        {
          title: "Places to visit",
          items: [
            {
              type: "place",
              title: "Senso-ji",
              note: null,
              startTime: null,
              endTime: null,
            },
          ],
        },
      ],
    });
  });

  it("numbers only day sections, so day 2 is the second day", () => {
    expect(mapTripDetail(response, { day: 2 })?.days).toEqual([day2]);
  });
});
