import { describe, expect, it } from "vitest";

import { WanderlogClient } from "../../src/wanderlog/client.js";
import { registerTools } from "../helpers/tools.js";

function place(id: string, name: string, lat: number, lng: number) {
  return {
    id: name.length,
    type: "place",
    place: { name, place_id: id, geometry: { location: { lat, lng } } },
  };
}

const response = {
  success: true,
  tripPlan: {
    id: 1,
    key: "trip-key",
    title: "Changsha",
    itinerary: {
      sections: [
        { mode: "placeList", heading: "Places to visit", blocks: [] },
        { mode: "dayPlan", date: "2027-01-11", heading: "", blocks: [] },
        {
          mode: "dayPlan",
          date: "2027-01-12",
          heading: "Yuelu Mountain",
          blocks: [
            place("A", "Airport", 28.19, 113.22),
            { id: 9, type: "note", text: { ops: [{ insert: "Lunch\n" }] } },
            place("B", "Orange Isle", 28.23, 113.05),
            place("C", "Yuelu Academy", 28.18, 112.94),
          ],
        },
      ],
    },
  },
  resources: {
    distancesBetweenPlaces: {
      '["A","B","driving"]': {
        fromPlaceId: "A",
        toPlaceId: "B",
        travelMode: "driving",
        route: {
          distance: { value: 21569.8, text: "13.4 mi" },
          duration: { value: 1230.3, text: "21 mins" },
        },
      },
      '["A","B","walking"]': {
        fromPlaceId: "A",
        toPlaceId: "B",
        travelMode: "walking",
        route: {
          distance: { value: 20000, text: "12.4 mi" },
          duration: { value: 15000, text: "4 hours 10 mins" },
        },
      },
    },
  },
};

function createClient(): WanderlogClient {
  return new WanderlogClient(
    { wanderlogCookie: "s%3Asecret-cookie" },
    async () => Response.json(response),
  );
}

describe("day route", () => {
  it("lists the day's stops with travel times and directions links", async () => {
    await expect(
      createClient().getDayRoute("trip-key", 2),
    ).resolves.toEqual({
      day: 2,
      date: "2027-01-12",
      title: "Yuelu Mountain",
      stops: ["Airport", "Orange Isle", "Yuelu Academy"],
      legs: [
        {
          from: "Airport",
          to: "Orange Isle",
          travel: [
            { mode: "driving", duration: "21 mins", distance: "13.4 mi" },
            {
              mode: "walking",
              duration: "4 hours 10 mins",
              distance: "12.4 mi",
            },
          ],
          directionsUrl:
            "https://www.google.com/maps/dir/?api=1&origin=28.19%2C113.22&origin_place_id=A&destination=28.23%2C113.05&destination_place_id=B",
        },
        {
          from: "Orange Isle",
          to: "Yuelu Academy",
          travel: [],
          directionsUrl:
            "https://www.google.com/maps/dir/?api=1&origin=28.23%2C113.05&origin_place_id=B&destination=28.18%2C112.94&destination_place_id=C",
        },
      ],
    });
  });

  it("rejects a day the trip does not have", async () => {
    await expect(createClient().getDayRoute("trip-key", 5)).rejects.toThrow(
      "This trip has no day 5. Use wanderlog_get_trip to see its days.",
    );
  });

  it("formats the route for the assistant", async () => {
    const { handlers } = registerTools(createClient());

    const result = (await handlers.get("wanderlog_get_day_route")?.({
      tripId: "trip-key",
      day: 2,
    })) as { content: Array<{ text: string }> };

    expect(result.content[0]!.text).toBe(
      [
        "Day 2 - Yuelu Mountain - 2027-01-12: Airport → Orange Isle → Yuelu Academy",
        "1. Airport → Orange Isle: 21 mins driving (13.4 mi); 4 hours 10 mins walking (12.4 mi)",
        "   https://www.google.com/maps/dir/?api=1&origin=28.19%2C113.22&origin_place_id=A&destination=28.23%2C113.05&destination_place_id=B",
        "2. Orange Isle → Yuelu Academy: no travel time from Wanderlog",
        "   https://www.google.com/maps/dir/?api=1&origin=28.23%2C113.05&origin_place_id=B&destination=28.18%2C112.94&destination_place_id=C",
      ].join("\n"),
    );
  });
});
